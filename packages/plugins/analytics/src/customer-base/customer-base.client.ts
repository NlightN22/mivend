import { Inject, Injectable } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';

import { ANALYTICS_PLUGIN_OPTIONS } from '../types';
import type { AnalyticsPluginOptions } from '../types';
import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../order-analytics/order-metrics.proto';
import {
    channelCredentials,
    fromTimestamp,
    readBearerKey,
    toClientError,
    toTimestamp,
} from '../order-analytics/order-metrics-grpc';
import type { WireTimestamp } from '../order-analytics/order-metrics-grpc';
import { ORDER_SLICES_PROTO } from '../order-slices/order-slices.proto';
import { CUSTOMER_BASE_PROTO } from './customer-base.proto';
import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { activeUnitCountWire } from './active-unit-count-wire';
import { CYCLE_BASES, UNIT_STATES } from './customer-base.types';
import type {
    ActiveUnitCountRequest,
    ActiveUnitCountRow,
    CycleBasis,
    UnitActivityPage,
    UnitActivityRequest,
    UnitActivityRow,
    UnitState,
} from './customer-base.types';

const CALL_TIMEOUT_MS = 60_000;

interface WireRow {
    unitId: string;
    lastShipmentDate?: WireTimestamp | null;
    firstShipmentDate?: WireTimestamp | null;
    shipmentDays: number;
    medianGapDays: string;
    amount: string;
    state: string;
    daysSinceLast: number;
    gapsSinceLast: string;
    cycleDays: number;
    cycleBasis: string;
    counterpartyId: string;
    deliveryPointId: string;
}

interface WireResponse {
    rows: WireRow[];
    nextPageToken: string;
    stateCounts: Array<{ state: string; units: string | number }>;
}

interface WireCountRow {
    periodStart?: WireTimestamp | null;
    activeUnits: string | number;
    dimensionId: string;
    setId: string;
}

type BaseClient = grpc.Client & {
    GetActiveUnitCount: (
        request: object,
        metadata: grpc.Metadata,
        options: grpc.CallOptions,
        callback: (error: grpc.ServiceError | null, response?: { rows: WireCountRow[] }) => void,
    ) => void;
    ListUnitActivity: (
        request: object,
        metadata: grpc.Metadata,
        options: grpc.CallOptions,
        callback: (error: grpc.ServiceError | null, response?: WireResponse) => void,
    ) => void;
};

function loadServiceConstructor(): grpc.ServiceClientConstructor {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(ORDER_METRICS_PROTO, root);
    protobuf.parse(ORDER_SLICES_PROTO, root);
    protobuf.parse(CUSTOMER_BASE_PROTO, root);
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    const loaded = grpc.loadPackageDefinition(definition) as unknown as {
        analytics: { v1: { CustomerBaseService: grpc.ServiceClientConstructor } };
    };
    return loaded.analytics.v1.CustomerBaseService;
}

const toState = (wire: string): UnitState => {
    const state = UNIT_STATES.find(known => `UNIT_STATE_${known}` === wire);
    if (!state)
        throw new OrderMetricsError('UNAVAILABLE', 'customer base answered an unknown state');
    return state;
};

const toBasis = (wire: string): CycleBasis | null => {
    const basis = CYCLE_BASES.find(known => `CYCLE_BASIS_${known}` === wire);
    return basis ?? null;
};

const toRow = (row: WireRow): UnitActivityRow => ({
    unitId: row.unitId,
    lastShipmentDate: fromTimestamp(row.lastShipmentDate),
    firstShipmentDate: fromTimestamp(row.firstShipmentDate),
    shipmentDays: row.shipmentDays,
    medianGapDays: row.medianGapDays || null,
    amount: row.amount,
    state: toState(row.state),
    daysSinceLast: row.daysSinceLast,
    gapsSinceLast: row.gapsSinceLast || null,
    cycleDays: row.cycleDays || null,
    cycleBasis: toBasis(row.cycleBasis),
    counterpartyId: row.counterpartyId || row.unitId,
    deliveryPointId: row.deliveryPointId || null,
});

// Server-side only: one page per call; the cycle multipliers, the blend and the floor are the service defaults, only the fallback scope is named.
@Injectable()
export class CustomerBaseClient {
    private client: BaseClient | null = null;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async listUnitActivity(request: UnitActivityRequest): Promise<UnitActivityPage> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const client = this.connection();
        const response = await new Promise<WireResponse>((resolve, reject) => {
            client.ListUnitActivity(
                {
                    criteria: {
                        from: toTimestamp(request.from),
                        to: toTimestamp(request.to),
                        timeZone: request.timeZone,
                        unit: 'ACTIVITY_UNIT_COUNTERPARTY',
                        counterpartyIds: request.counterpartyIds,
                    },
                    asOf: toTimestamp(request.asOf),
                    sort: `UNIT_SORT_${request.sort}`,
                    pageSize: request.pageSize,
                    pageToken: request.pageToken,
                    states: request.states.map(state => `UNIT_STATE_${state}`),
                    cyclePolicy: { fallbackScope: 'CYCLE_FALLBACK_SCOPE_SAME_FILTER_SET' },
                },
                metadata,
                { deadline: Date.now() + CALL_TIMEOUT_MS },
                (error, result) =>
                    error
                        ? reject(toClientError(error))
                        : resolve(result ?? { rows: [], nextPageToken: '', stateCounts: [] }),
            );
        });
        const stateCounts = { ACTIVE: 0, FADING: 0, LOST: 0, NEW: 0 };
        for (const entry of response.stateCounts) {
            stateCounts[toState(entry.state)] = Number(entry.units);
        }
        return {
            rows: response.rows.map(toRow),
            nextPageToken: response.nextPageToken,
            stateCounts,
        };
    }

    // One call: the net amount of a unit is summed over the lines the filters keep, per month and per set.
    async getActiveUnitCount(request: ActiveUnitCountRequest): Promise<ActiveUnitCountRow[]> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const client = this.connection();
        const response = await new Promise<{ rows: WireCountRow[] }>((resolve, reject) => {
            client.GetActiveUnitCount(
                activeUnitCountWire(request),
                metadata,
                { deadline: Date.now() + CALL_TIMEOUT_MS },
                (error, result) =>
                    error ? reject(toClientError(error)) : resolve(result ?? { rows: [] }),
            );
        });
        return response.rows.map(row => ({
            setId: row.setId,
            periodStart: fromTimestamp(row.periodStart),
            dimensionId: row.dimensionId,
            activeUnits: Number(row.activeUnits),
        }));
    }

    private connection(): BaseClient {
        if (!this.client) {
            const Service = loadServiceConstructor();
            this.client = new Service(
                this.options.orderMetricsAddress as string,
                channelCredentials(this.options),
            ) as unknown as BaseClient;
        }
        return this.client;
    }
}
