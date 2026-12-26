import { Inject, Injectable } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';

import { ANALYTICS_PLUGIN_OPTIONS } from '../types';
import type { AnalyticsPluginOptions } from '../types';
import { TIMESTAMP_PROTO } from '../order-analytics/order-metrics.proto';
import {
    channelCredentials,
    readBearerKey,
    toClientError,
} from '../order-analytics/order-metrics-grpc';
import { PAYMENT_CYCLE_PROTO } from './payment-cycle.proto';

const CALL_TIMEOUT_MS = 60_000;
export const PAYMENT_CYCLE_BATCH = 1000;

export interface PaymentCycleRow {
    counterpartyId: string;
    currency: string;
    documentsPaid: number;
    meanDays: number;
    p50Days: number;
    p90Days: number;
    documentsUnpaid: number;
    insufficientData: boolean;
}

interface WireRow {
    counterpartyId: string;
    currency: string;
    documentsPaid: string | number;
    meanDays: string;
    p50Days: string;
    p90Days: string;
    documentsUnpaid: string | number;
    insufficientData: boolean;
}

type CycleClient = grpc.Client & {
    GetPaymentCycle: (
        request: object,
        metadata: grpc.Metadata,
        options: grpc.CallOptions,
        callback: (error: grpc.ServiceError | null, response?: { rows: WireRow[] }) => void,
    ) => void;
};

function loadServiceConstructor(): grpc.ServiceClientConstructor {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(PAYMENT_CYCLE_PROTO, root);
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    const loaded = grpc.loadPackageDefinition(definition) as unknown as {
        analytics: { v1: { PaymentCycleService: grpc.ServiceClientConstructor } };
    };
    return loaded.analytics.v1.PaymentCycleService;
}

// Days between a sale and the payment that closed it, per counterparty (1C ids) and currency; at most 1000 ids per call.
@Injectable()
export class PaymentCycleClient {
    private client: CycleClient | null = null;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async getPaymentCycle(counterpartyIds: string[], windowMonths = 6): Promise<PaymentCycleRow[]> {
        const rows: PaymentCycleRow[] = [];
        for (let i = 0; i < counterpartyIds.length; i += PAYMENT_CYCLE_BATCH) {
            rows.push(
                ...(await this.call(
                    counterpartyIds.slice(i, i + PAYMENT_CYCLE_BATCH),
                    windowMonths,
                )),
            );
        }
        return rows;
    }

    private async call(ids: string[], windowMonths: number): Promise<PaymentCycleRow[]> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const response = await new Promise<{ rows: WireRow[] }>((resolve, reject) => {
            this.connection().GetPaymentCycle(
                { counterpartyIds: ids, windowMonths },
                metadata,
                { deadline: Date.now() + CALL_TIMEOUT_MS },
                (error, result) =>
                    error ? reject(toClientError(error)) : resolve(result ?? { rows: [] }),
            );
        });
        return response.rows.map(row => ({
            counterpartyId: row.counterpartyId,
            currency: row.currency,
            documentsPaid: Number(row.documentsPaid),
            meanDays: Number(row.meanDays),
            p50Days: Number(row.p50Days),
            p90Days: Number(row.p90Days),
            documentsUnpaid: Number(row.documentsUnpaid),
            insufficientData: row.insufficientData,
        }));
    }

    private connection(): CycleClient {
        if (!this.client) {
            const Service = loadServiceConstructor();
            this.client = new Service(
                this.options.orderMetricsAddress as string,
                channelCredentials(this.options),
            ) as unknown as CycleClient;
        }
        return this.client;
    }
}

// One term per counterparty: the median payment days of the currency with the most paid documents; too little data gives none.
export function medianCycleByCounterparty(rows: PaymentCycleRow[]): Map<string, number> {
    const best = new Map<string, PaymentCycleRow>();
    for (const row of rows) {
        if (row.insufficientData) continue;
        const current = best.get(row.counterpartyId);
        if (!current || row.documentsPaid > current.documentsPaid)
            best.set(row.counterpartyId, row);
    }
    return new Map([...best].map(([id, row]) => [id, row.p50Days]));
}
