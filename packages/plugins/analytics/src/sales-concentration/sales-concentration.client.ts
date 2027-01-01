import { Inject, Injectable } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';
import { Logger } from '@vendure/core';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../order-analytics/order-metrics.proto';
import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { ORDER_SLICES_PROTO } from '../order-slices/order-slices.proto';
import {
    ERROR_KINDS,
    readMetricsKey,
    toWireRequest,
} from '../sales-analytics/sales-metrics.client';
import { SALES_METRICS_PROTO } from '../sales-analytics/sales-metrics.proto';
import { ANALYTICS_PLUGIN_OPTIONS, loggerCtx } from '../types';
import type { AnalyticsPluginOptions } from '../types';
import { SALES_CONCENTRATION_PROTO } from './sales-concentration.proto';
import type {
    AbcClass,
    ConcentrationRequest,
    SalesConcentrationResult,
} from './sales-concentration.types';

const CALL_TIMEOUT_MS = 20_000;
const SLOW_CALL_MS = 1_000;

interface WireResponse {
    rows: Array<{
        dimensionId: string;
        currency: string;
        rank: number;
        amount: string;
        share: string;
        cumulativeShare: string;
        abcClass: string;
    }>;
    classes: Array<{
        currency: string;
        abcClass: string;
        count: string | number;
        amount: string;
        share: string;
    }>;
    totals: Array<{
        currency: string;
        amount: string;
        rankedCount: string | number;
        notPositiveCount: string | number;
    }>;
    unresolvedCurrencies: string[];
}

type ConcentrationStub = grpc.Client & {
    GetSalesConcentration: (
        request: object,
        metadata: grpc.Metadata,
        options: grpc.CallOptions,
        callback: (error: grpc.ServiceError | null, response?: WireResponse) => void,
    ) => void;
};

const CLASSES: Record<string, AbcClass> = {
    ABC_CLASS_A: 'A',
    ABC_CLASS_B: 'B',
    ABC_CLASS_C: 'C',
};

function abcClass(wire: string): AbcClass {
    const value = CLASSES[wire];
    if (!value) throw new OrderMetricsError('UNAVAILABLE', `unknown ABC class ${wire}`);
    return value;
}

export function loadService(): grpc.ServiceClientConstructor {
    const root = new protobuf.Root();
    for (const text of [
        TIMESTAMP_PROTO,
        ORDER_METRICS_PROTO,
        ORDER_SLICES_PROTO,
        SALES_METRICS_PROTO,
        SALES_CONCENTRATION_PROTO,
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
            analytics: { v1: { SalesConcentrationService: grpc.ServiceClientConstructor } };
        }
    ).analytics.v1.SalesConcentrationService;
}

export function toConcentrationResult(wire: WireResponse): SalesConcentrationResult {
    return {
        rows: wire.rows.map(r => ({ ...r, abcClass: abcClass(r.abcClass) })),
        classes: wire.classes.map(c => ({
            ...c,
            abcClass: abcClass(c.abcClass),
            count: Number(c.count),
        })),
        totals: wire.totals.map(t => ({
            ...t,
            rankedCount: Number(t.rankedCount),
            notPositiveCount: Number(t.notPositiveCount),
        })),
        unresolvedCurrencies: wire.unresolvedCurrencies ?? [],
    };
}

// Server-side only: the key file path comes from the environment and its content never leaves this class.
@Injectable()
export class SalesConcentrationClient {
    private stub?: ConcentrationStub;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async getSalesConcentration(
        request: ConcentrationRequest,
        deadlineMs: number = CALL_TIMEOUT_MS,
    ): Promise<SalesConcentrationResult> {
        const started = Date.now();
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${await readMetricsKey(this.options)}`);
        const client = this.connection();
        const payload = {
            query: toWireRequest(request.query),
            classAPercent: request.classAPercent,
            classBPercent: request.classBPercent,
            limit: request.limit,
        };
        const wire = await new Promise<WireResponse>((resolve, reject) => {
            client.GetSalesConcentration(
                payload,
                metadata,
                { deadline: Date.now() + deadlineMs },
                (error, result) => {
                    const took = Date.now() - started;
                    if (took > SLOW_CALL_MS) {
                        Logger.warn(`Sales concentration call took ${took} ms`, loggerCtx);
                    }
                    if (!error) {
                        resolve(
                            result ?? {
                                rows: [],
                                classes: [],
                                totals: [],
                                unresolvedCurrencies: [],
                            },
                        );
                        return;
                    }
                    reject(
                        new OrderMetricsError(
                            ERROR_KINDS[error.code] ?? 'UNAVAILABLE',
                            `sales concentration call failed with status ${error.code}`,
                        ),
                    );
                },
            );
        });
        return toConcentrationResult(wire);
    }

    private connection(): ConcentrationStub {
        if (this.stub) return this.stub;
        const Service = loadService();
        this.stub = new Service(
            this.options.orderMetricsAddress as string,
            this.options.orderMetricsCredentials ??
                (this.options.orderMetricsInsecure
                    ? grpc.credentials.createInsecure()
                    : grpc.credentials.createSsl()),
        ) as unknown as ConcentrationStub;
        return this.stub;
    }
}
