import { Inject, Injectable } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import { Logger } from '@vendure/core';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';
import { readFile } from 'node:fs/promises';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../order-analytics/order-metrics.proto';
import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import type { OrderMetricsErrorKind } from '../order-analytics/order-metrics.types';
import { ANALYTICS_PLUGIN_OPTIONS, loggerCtx } from '../types';
import type { AnalyticsPluginOptions } from '../types';
import { ORDER_SLICES_PROTO } from '../order-slices/order-slices.proto';
import { SALES_DYNAMICS_PROTO } from './sales-dynamics.proto';
import { SALES_METRICS_PROTO } from './sales-metrics.proto';
import type {
    SalesAmount,
    SalesChange,
    SalesDynamics,
    SalesMetricsRequest,
    SalesTurnover,
} from './sales-metrics.types';

const CALL_TIMEOUT_MS = 20_000;
const SLOW_CALL_MS = 1_000;

interface WireTimestamp {
    seconds: string | number;
    nanos: number;
}

interface WireAmount {
    amount: string;
    amountExcludingVatBasis: string;
    documentCount: string | number;
    documentsWithoutAmount: string | number;
}

interface WireRow {
    periodStart?: WireTimestamp | null;
    dimensionId: string;
    currency: string;
    sales: WireAmount;
    returns: WireAmount;
    corrections: WireAmount;
    netSales: WireAmount;
}

interface WireResponse {
    rows: WireRow[];
    correctionsWithoutEffect: string | number;
    unresolvedCurrencies: string[];
}

interface WireChange {
    amount: string;
    delta: string;
    percent: string;
}

interface WireDynamicsRow {
    periodStart?: WireTimestamp | null;
    dimensionId: string;
    currency: string;
    amount: string;
    documentCount: string | number;
    previous?: WireChange | null;
    yearAgo?: WireChange | null;
}

interface WireDynamicsResponse {
    rows: WireDynamicsRow[];
    previousFrom?: WireTimestamp | null;
    previousTo?: WireTimestamp | null;
    yearAgoFrom?: WireTimestamp | null;
    yearAgoTo?: WireTimestamp | null;
    correctionsWithoutEffect: string | number;
    unresolvedCurrencies: string[];
}

type SalesCall<R> = (
    request: object,
    metadata: grpc.Metadata,
    options: grpc.CallOptions,
    callback: (error: grpc.ServiceError | null, response?: R) => void,
) => void;

type SalesClient = grpc.Client & { GetSalesTurnover: SalesCall<WireResponse> };
type DynamicsClient = grpc.Client & { GetSalesDynamics: SalesCall<WireDynamicsResponse> };

export const ERROR_KINDS: Record<number, OrderMetricsErrorKind> = {
    [grpc.status.UNAUTHENTICATED]: 'UNAUTHENTICATED',
    [grpc.status.INVALID_ARGUMENT]: 'INVALID_ARGUMENT',
    [grpc.status.PERMISSION_DENIED]: 'PERMISSION_DENIED',
    [grpc.status.RESOURCE_EXHAUSTED]: 'TOO_LARGE',
    [grpc.status.DEADLINE_EXCEEDED]: 'TIMEOUT',
};

function loadServices(): {
    sales: grpc.ServiceClientConstructor;
    dynamics: grpc.ServiceClientConstructor;
} {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(ORDER_METRICS_PROTO, root);
    protobuf.parse(ORDER_SLICES_PROTO, root);
    protobuf.parse(SALES_METRICS_PROTO, root);
    protobuf.parse(SALES_DYNAMICS_PROTO, root);
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    const loaded = grpc.loadPackageDefinition(definition) as unknown as {
        analytics: {
            v1: {
                SalesMetricsService: grpc.ServiceClientConstructor;
                SalesDynamicsService: grpc.ServiceClientConstructor;
            };
        };
    };
    return {
        sales: loaded.analytics.v1.SalesMetricsService,
        dynamics: loaded.analytics.v1.SalesDynamicsService,
    };
}

const toTimestamp = (date: Date): WireTimestamp => ({
    seconds: String(Math.floor(date.getTime() / 1000)),
    nanos: (date.getTime() % 1000) * 1_000_000,
});

const fromTimestamp = (value?: WireTimestamp | null): Date | null =>
    value ? new Date(Number(value.seconds) * 1000 + Math.floor(value.nanos / 1_000_000)) : null;

const toAmount = (wire?: WireAmount | null): SalesAmount => ({
    amount: wire?.amount ?? '0.00',
    amountExcludingVatBasis: wire?.amountExcludingVatBasis ?? '0.00',
    documentCount: Number(wire?.documentCount ?? 0),
    documentsWithoutAmount: Number(wire?.documentsWithoutAmount ?? 0),
});

export const toWireRequest = (request: SalesMetricsRequest): object => ({
    from: toTimestamp(request.from),
    to: toTimestamp(request.to),
    granularity: `GRANULARITY_${request.granularity}`,
    dimension: `SALES_DIMENSION_${request.dimension}`,
    timeZone: request.timeZone,
    counterpartyIds: request.counterpartyIds,
    organizationIds: request.organizationIds,
    contractIds: request.contractIds,
    counterpartyManagerIds: request.counterpartyManagerIds,
    mainManagerOnly: request.mainManagerOnly,
    excludeCounterpartyIds: request.excludeCounterpartyIds,
    excludeOrganizationIds: request.excludeOrganizationIds,
    excludeContractIds: request.excludeContractIds,
    excludeCounterpartyManagerIds: request.excludeCounterpartyManagerIds,
    counterpartyGroupIds: request.counterpartyGroupIds,
    excludeCounterpartyGroupIds: request.excludeCounterpartyGroupIds,
    manufacturerIds: request.manufacturerIds,
    counterpartySets: request.counterpartySets ?? [],
});

export async function readMetricsKey(options: AnalyticsPluginOptions): Promise<string> {
    const { orderMetricsAddress, orderMetricsKeyFile } = options;
    if (!orderMetricsAddress || !orderMetricsKeyFile) {
        throw new OrderMetricsError('NOT_CONFIGURED', 'sales metrics are not configured');
    }
    let key = '';
    try {
        key = (await readFile(orderMetricsKeyFile, 'utf8')).trim();
    } catch {
        throw new OrderMetricsError('NOT_CONFIGURED', 'sales metrics key file is unreadable');
    }
    if (!key) throw new OrderMetricsError('NOT_CONFIGURED', 'sales metrics key file is empty');
    return key;
}

// Server-side only: the key file path comes from the environment and its content never leaves this class.
@Injectable()
export class SalesMetricsClient {
    private clients: Partial<Record<'sales' | 'dynamics', grpc.Client>> = {};

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async getSalesTurnover(
        request: SalesMetricsRequest,
        deadlineMs?: number,
    ): Promise<SalesTurnover> {
        const response = await this.call<WireResponse>(
            client => (client as SalesClient).GetSalesTurnover.bind(client),
            'sales',
            toWireRequest(request),
            { rows: [], correctionsWithoutEffect: 0, unresolvedCurrencies: [] },
            deadlineMs,
        );
        return {
            rows: response.rows.map(row => ({
                periodStart: fromTimestamp(row.periodStart),
                dimensionId: row.dimensionId,
                currency: row.currency,
                sales: toAmount(row.sales),
                returns: toAmount(row.returns),
                corrections: toAmount(row.corrections),
                netSales: toAmount(row.netSales),
            })),
            correctionsWithoutEffect: Number(response.correctionsWithoutEffect),
            unresolvedCurrencies: response.unresolvedCurrencies ?? [],
        };
    }

    async getSalesDynamics(
        request: SalesMetricsRequest,
        deadlineMs?: number,
    ): Promise<SalesDynamics> {
        const response = await this.call<WireDynamicsResponse>(
            client => (client as DynamicsClient).GetSalesDynamics.bind(client),
            'dynamics',
            { query: toWireRequest(request) },
            { rows: [], correctionsWithoutEffect: 0, unresolvedCurrencies: [] },
            deadlineMs,
        );
        const change = (wire?: WireChange | null): SalesChange => ({
            amount: wire?.amount ?? '0.00',
            delta: wire?.delta ?? '0.00',
            percent: wire?.percent ?? '',
        });
        return {
            rows: response.rows.map(row => ({
                periodStart: fromTimestamp(row.periodStart),
                dimensionId: row.dimensionId,
                currency: row.currency,
                amount: row.amount,
                documentCount: Number(row.documentCount),
                previous: change(row.previous),
                yearAgo: change(row.yearAgo),
            })),
            previousFrom: fromTimestamp(response.previousFrom),
            previousTo: fromTimestamp(response.previousTo),
            yearAgoFrom: fromTimestamp(response.yearAgoFrom),
            yearAgoTo: fromTimestamp(response.yearAgoTo),
            correctionsWithoutEffect: Number(response.correctionsWithoutEffect),
            unresolvedCurrencies: response.unresolvedCurrencies ?? [],
        };
    }

    private async call<R>(
        method: (client: grpc.Client) => SalesCall<R>,
        service: 'sales' | 'dynamics',
        payload: object,
        empty: R,
        deadlineMs: number = CALL_TIMEOUT_MS,
    ): Promise<R> {
        const started = Date.now();
        const key = await readMetricsKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const client = this.connection(service);
        return new Promise<R>((resolve, reject) => {
            method(client)(
                payload,
                metadata,
                { deadline: Date.now() + deadlineMs },
                (error, result) => {
                    const took = Date.now() - started;
                    if (took > SLOW_CALL_MS) {
                        Logger.warn(`Sales metrics ${service} call took ${took} ms`, loggerCtx);
                    }
                    return error
                        ? reject(
                              new OrderMetricsError(
                                  ERROR_KINDS[error.code] ?? 'UNAVAILABLE',
                                  `sales metrics call failed with status ${error.code}`,
                              ),
                          )
                        : resolve(result ?? empty);
                },
            );
        });
    }

    private connection(service: 'sales' | 'dynamics'): grpc.Client {
        const cached = this.clients[service];
        if (cached) return cached;
        const Service = loadServices()[service];
        const created = new Service(
            this.options.orderMetricsAddress as string,
            this.options.orderMetricsCredentials ??
                (this.options.orderMetricsInsecure
                    ? grpc.credentials.createInsecure()
                    : grpc.credentials.createSsl()),
        );
        this.clients[service] = created;
        return created;
    }
}
