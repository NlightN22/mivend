import { Inject, Injectable } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../order-analytics/order-metrics.proto';
import {
    channelCredentials,
    readBearerKey,
    toClientError,
    toTimestamp,
} from '../order-analytics/order-metrics-grpc';
import { ORDER_SLICES_PROTO } from '../order-slices/order-slices.proto';
import { SALES_METRICS_PROTO } from '../sales-analytics/sales-metrics.proto';
import { ANALYTICS_PLUGIN_OPTIONS } from '../types';
import type { AnalyticsPluginOptions } from '../types';
import { ORDER_FREQUENCY_PROTO } from './order-frequency.proto';
import type {
    OrderFrequencyRequest,
    OrderFrequencyRow,
    OrderFrequencyWireRow,
} from './order-frequency.types';

const CALL_TIMEOUT_MS = 20_000;

type FrequencyClient = grpc.Client & {
    GetOrderFrequency: (
        request: object,
        metadata: grpc.Metadata,
        options: grpc.CallOptions,
        callback: (
            error: grpc.ServiceError | null,
            response?: { rows: OrderFrequencyWireRow[] },
        ) => void,
    ) => void;
};

export function loadService(): grpc.ServiceClientConstructor {
    const root = new protobuf.Root();
    for (const text of [
        TIMESTAMP_PROTO,
        ORDER_METRICS_PROTO,
        ORDER_SLICES_PROTO,
        SALES_METRICS_PROTO,
        ORDER_FREQUENCY_PROTO,
    ]) {
        protobuf.parse(text, root);
    }
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    return (
        grpc.loadPackageDefinition(definition) as unknown as {
            analytics: { v1: { OrderFrequencyService: grpc.ServiceClientConstructor } };
        }
    ).analytics.v1.OrderFrequencyService;
}

// An empty figure is null so that "no interval" is never shown as zero.
export function toFrequencyRows(rows: OrderFrequencyWireRow[]): OrderFrequencyRow[] {
    return rows.map(r => ({
        dimensionId: r.dimensionId,
        currency: r.currency,
        orderCount: Number(r.orderCount),
        ordersWithoutAmount: Number(r.ordersWithoutAmount),
        amount: r.amount,
        averageCheck: r.averageCheck || null,
        medianIntervalDays: r.medianIntervalDays || null,
        intervalCount: Number(r.intervalCount),
    }));
}

export function toWirePayload(request: OrderFrequencyRequest): object {
    return {
        query: {
            from: toTimestamp(request.from),
            to: toTimestamp(request.to),
            granularity: 'GRANULARITY_NONE',
            dimension: 'DIMENSION_CUSTOMER',
            timeZone: request.timeZone,
            customerIds: request.customerIds,
        },
        counterpartySets: request.counterpartySets ?? [],
        limit: request.limit,
    };
}

// Server-side only: the key file path comes from the environment and its content never leaves this class.
@Injectable()
export class OrderFrequencyClient {
    private stub?: FrequencyClient;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async getOrderFrequency(
        request: OrderFrequencyRequest,
        deadlineMs: number = CALL_TIMEOUT_MS,
    ): Promise<OrderFrequencyRow[]> {
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${await readBearerKey(this.options)}`);
        const client = this.connection();
        const wire = await new Promise<{ rows: OrderFrequencyWireRow[] }>((resolve, reject) => {
            client.GetOrderFrequency(
                toWirePayload(request),
                metadata,
                { deadline: Date.now() + deadlineMs },
                (error, result) =>
                    error ? reject(toClientError(error)) : resolve(result ?? { rows: [] }),
            );
        });
        return toFrequencyRows(wire.rows);
    }

    private connection(): FrequencyClient {
        if (!this.stub) {
            this.stub = new (loadService())(
                this.options.orderMetricsAddress as string,
                channelCredentials(this.options),
            ) as unknown as FrequencyClient;
        }
        return this.stub;
    }
}
