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
import { ORDER_SLICES_PROTO } from './order-slices.proto';
import type { OrderSlicesRequest, SliceCondition, SliceTurnoverRow } from './order-slices.types';

const CALL_TIMEOUT_MS = 30_000;

interface WireRow {
    sliceId: string;
    periodStart?: WireTimestamp | null;
    currency: string;
    orderCount?: string | number | null;
    productQuantity: string;
    productAmount: string;
    linesWithoutAmount: string | number;
    contractId?: string;
}

type SlicesClient = grpc.Client & {
    GetOrderTurnoverBySlices: (
        request: object,
        metadata: grpc.Metadata,
        options: grpc.CallOptions,
        callback: (error: grpc.ServiceError | null, response?: { rows: WireRow[] }) => void,
    ) => void;
};

function loadServiceConstructor(): grpc.ServiceClientConstructor {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(ORDER_METRICS_PROTO, root);
    protobuf.parse(ORDER_SLICES_PROTO, root);
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    const loaded = grpc.loadPackageDefinition(definition) as unknown as {
        analytics: { v1: { OrderSliceMetricsService: grpc.ServiceClientConstructor } };
    };
    return loaded.analytics.v1.OrderSliceMetricsService;
}

// An absent min, max or boolValue key stays unset on the wire.
const wireCondition = (condition?: Partial<SliceCondition>): SliceCondition => ({
    productIds: condition?.productIds ?? [],
    manufacturerIds: condition?.manufacturerIds ?? [],
    manufacturerGroupIds: condition?.manufacturerGroupIds ?? [],
    productCategoryIds: condition?.productCategoryIds ?? [],
    propertyFilters: condition?.propertyFilters ?? [],
});

// Server-side only: one call, no splitting; OrderSliceAnalyticsService owns the budgets and the retry.
@Injectable()
export class OrderSlicesClient {
    private client: SlicesClient | null = null;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async getOrderTurnoverBySlices(request: OrderSlicesRequest): Promise<SliceTurnoverRow[]> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const client = this.connection();
        const response = await new Promise<{ rows: WireRow[] }>((resolve, reject) => {
            client.GetOrderTurnoverBySlices(
                {
                    from: toTimestamp(request.from),
                    to: toTimestamp(request.to),
                    granularity: `GRANULARITY_${request.granularity}`,
                    timeZone: request.timeZone,
                    organizationIds: request.organizationIds,
                    basis: `ORDER_SLICE_BASIS_${request.basis ?? 'ORDERS'}`,
                    ...(request.contractIds?.length
                        ? { contractIds: request.contractIds, split: 'SLICE_SPLIT_CONTRACT' }
                        : {}),
                    slices: request.slices.map(slice => ({
                        sliceId: slice.sliceId,
                        customerIds: slice.customerIds,
                        customerGroupIds: slice.customerGroupIds ?? [],
                        counterpartyAnyManagerIds: slice.counterpartyAnyManagerIds ?? [],
                        condition: wireCondition(slice.condition),
                        includeConditions: (slice.includeConditions ?? []).map(wireCondition),
                        excludeConditions: (slice.excludeConditions ?? []).map(wireCondition),
                        negateCondition: slice.negateCondition ?? false,
                        ...(slice.validFrom ? { validFrom: toTimestamp(slice.validFrom) } : {}),
                        ...(slice.validTo ? { validTo: toTimestamp(slice.validTo) } : {}),
                    })),
                },
                metadata,
                { deadline: Date.now() + CALL_TIMEOUT_MS },
                (error, result) =>
                    error ? reject(toClientError(error)) : resolve(result ?? { rows: [] }),
            );
        });
        return response.rows.map(row => ({
            sliceId: row.sliceId,
            periodStart: fromTimestamp(row.periodStart),
            currency: row.currency,
            orderCount: row.orderCount == null ? null : Number(row.orderCount),
            productQuantity: row.productQuantity,
            productAmount: row.productAmount,
            linesWithoutAmount: Number(row.linesWithoutAmount),
            ...(request.contractIds?.length ? { contractId: row.contractId ?? '' } : {}),
        }));
    }

    private connection(): SlicesClient {
        if (!this.client) {
            const Service = loadServiceConstructor();
            this.client = new Service(
                this.options.orderMetricsAddress as string,
                channelCredentials(this.options),
            ) as unknown as SlicesClient;
        }
        return this.client;
    }
}
