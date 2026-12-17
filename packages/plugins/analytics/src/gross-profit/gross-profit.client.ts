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
import { GROSS_PROFIT_PROTO } from './gross-profit.proto';
import type { GrossProfitRequest, GrossProfitRow } from './gross-profit.types';

const CALL_TIMEOUT_MS = 30_000;

interface WireRow {
    periodStart?: WireTimestamp | null;
    dimensionId: string;
    currency: string;
    revenueNet: string;
    coveredRevenueNet: string;
    cost: string;
    grossProfit: string;
    retroBonus: string;
    coveredRetroBonus: string;
    grossProfitBeforeRetroBonus: string;
    discount?: string;
    discountLinesUnknown?: string | number;
    coverage?: {
        linesTotal: string | number;
        linesWithCost: string | number;
        linesEstimated: string | number;
    } | null;
}

type GrossProfitGrpc = grpc.Client & {
    GetGrossProfit: (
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
    protobuf.parse(GROSS_PROFIT_PROTO, root);
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    const loaded = grpc.loadPackageDefinition(definition) as unknown as {
        analytics: { v1: { GrossProfitService: grpc.ServiceClientConstructor } };
    };
    return loaded.analytics.v1.GrossProfitService;
}

const orNull = (value: string): string | null => (value === '' ? null : value);

// Server-side only: one call, no splitting; GrossProfitAnalyticsService owns chunking and the budget.
@Injectable()
export class GrossProfitClient {
    private client: GrossProfitGrpc | null = null;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async getGrossProfit(
        request: GrossProfitRequest,
        timeoutMs: number = CALL_TIMEOUT_MS,
    ): Promise<GrossProfitRow[]> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const { from, to, granularity, dimension, ...filters } = request;
        const response = await new Promise<{ rows: WireRow[] }>((resolve, reject) => {
            this.connection().GetGrossProfit(
                {
                    ...filters,
                    from: toTimestamp(from),
                    to: toTimestamp(to),
                    granularity: `GRANULARITY_${granularity}`,
                    dimension: `GROSS_PROFIT_DIMENSION_${dimension}`,
                    basis: 'GROSS_PROFIT_BASIS_SALES',
                },
                metadata,
                { deadline: Date.now() + timeoutMs },
                (error, result) =>
                    error ? reject(toClientError(error)) : resolve(result ?? { rows: [] }),
            );
        });
        return response.rows.map(row => ({
            periodStart: fromTimestamp(row.periodStart),
            dimensionId: row.dimensionId,
            currency: row.currency,
            revenueNet: row.revenueNet,
            coveredRevenueNet: orNull(row.coveredRevenueNet),
            cost: orNull(row.cost),
            grossProfit: orNull(row.grossProfit),
            retroBonus: orNull(row.retroBonus),
            coveredRetroBonus: orNull(row.coveredRetroBonus),
            grossProfitBeforeRetroBonus: orNull(row.grossProfitBeforeRetroBonus),
            discount: orNull(row.discount ?? ''),
            discountLinesUnknown: Number(row.discountLinesUnknown ?? 0),
            coverage: {
                linesTotal: Number(row.coverage?.linesTotal ?? 0),
                linesWithCost: Number(row.coverage?.linesWithCost ?? 0),
                linesEstimated: Number(row.coverage?.linesEstimated ?? 0),
            },
        }));
    }

    private connection(): GrossProfitGrpc {
        if (!this.client) {
            const Service = loadServiceConstructor();
            this.client = new Service(
                this.options.orderMetricsAddress as string,
                channelCredentials(this.options),
            ) as unknown as GrossProfitGrpc;
        }
        return this.client;
    }
}
