import { Inject, Injectable } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';

import { ANALYTICS_PLUGIN_OPTIONS } from '../types';
import type { AnalyticsPluginOptions } from '../types';
import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from './order-metrics.proto';
import {
    channelCredentials,
    fromTimestamp,
    readBearerKey,
    toClientError,
    toTimestamp,
} from './order-metrics-grpc';
import type { WireTimestamp } from './order-metrics-grpc';
import type {
    OrderFilterKind,
    OrderFilterValue,
    OrderMetricsRequest,
    OrderTurnoverRow,
} from './order-metrics.types';

const CALL_TIMEOUT_MS = 20_000;

interface WireRow {
    periodStart?: WireTimestamp | null;
    dimensionId: string;
    currency: string;
    turnover: string;
    orderCount: string | number;
    ordersWithoutAmount: string | number;
    turnoverExcludingVat: string;
    vatTotal: string;
    productQuantity: string;
    productAmount: string;
    productLinesWithoutAmount: string | number;
}

type TurnoverCall = (
    request: object,
    metadata: grpc.Metadata,
    options: grpc.CallOptions,
    callback: (error: grpc.ServiceError | null, response?: { rows: WireRow[] }) => void,
) => void;

type ValuesCall = (
    request: object,
    metadata: grpc.Metadata,
    options: grpc.CallOptions,
    callback: (
        error: grpc.ServiceError | null,
        response?: { values: Array<{ value: string; orderCount: string | number }> },
    ) => void,
) => void;

type TurnoverClient = grpc.Client & {
    GetOrderTurnover: TurnoverCall;
    ListOrderTurnoverFilterValues: ValuesCall;
};

function loadServiceConstructor(): grpc.ServiceClientConstructor {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(ORDER_METRICS_PROTO, root);
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    const loaded = grpc.loadPackageDefinition(definition) as unknown as {
        analytics: { v1: { OrderMetricsService: grpc.ServiceClientConstructor } };
    };
    return loaded.analytics.v1.OrderMetricsService;
}

// Server-side only: the key file path comes from the environment and its content never leaves this class.
@Injectable()
export class OrderMetricsClient {
    private client: TurnoverClient | null = null;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async getOrderTurnover(request: OrderMetricsRequest): Promise<OrderTurnoverRow[]> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const client = this.connection();
        const response = await new Promise<{ rows: WireRow[] }>((resolve, reject) => {
            client.GetOrderTurnover(
                {
                    from: toTimestamp(request.from),
                    to: toTimestamp(request.to),
                    granularity: `GRANULARITY_${request.granularity}`,
                    dimension: `DIMENSION_${request.dimension}`,
                    timeZone: request.timeZone,
                    customerIds: request.customerIds,
                    organizationIds: request.organizationIds,
                    pointOfSaleIds: request.pointOfSaleIds,
                    managerIds: request.managerIds,
                    counterpartyManagerIds: request.counterpartyManagerIds,
                    mainManagerOnly: request.mainManagerOnly,
                    productIds: request.productIds,
                    manufacturerIds: request.manufacturerIds,
                    excludeCustomerIds: request.excludeCustomerIds,
                    excludeOrganizationIds: request.excludeOrganizationIds,
                    excludePointOfSaleIds: request.excludePointOfSaleIds,
                    excludeManagerIds: request.excludeManagerIds,
                    excludeCounterpartyManagerIds: request.excludeCounterpartyManagerIds,
                    excludeProductIds: request.excludeProductIds,
                    excludeManufacturerIds: request.excludeManufacturerIds,
                    manufacturerGroupIds: request.manufacturerGroupIds,
                    excludeManufacturerGroupIds: request.excludeManufacturerGroupIds,
                    productCategoryIds: request.productCategoryIds,
                    excludeProductCategoryIds: request.excludeProductCategoryIds,
                    customerGroupIds: request.customerGroupIds,
                    excludeCustomerGroupIds: request.excludeCustomerGroupIds,
                    shipmentSchemes: request.shipmentSchemes ?? [],
                    excludeShipmentSchemes: request.excludeShipmentSchemes ?? [],
                    orderStatuses: request.orderStatuses ?? [],
                    excludeOrderStatuses: request.excludeOrderStatuses ?? [],
                },
                metadata,
                { deadline: Date.now() + CALL_TIMEOUT_MS },
                (error, result) =>
                    error ? reject(toClientError(error)) : resolve(result ?? { rows: [] }),
            );
        });
        return response.rows.map(row => ({
            periodStart: fromTimestamp(row.periodStart),
            dimensionId: row.dimensionId,
            currency: row.currency,
            turnover: row.turnover,
            turnoverExcludingVat: row.turnoverExcludingVat,
            vatTotal: row.vatTotal,
            orderCount: Number(row.orderCount),
            ordersWithoutAmount: Number(row.ordersWithoutAmount),
            productQuantity: row.productQuantity,
            productAmount: row.productAmount,
            productLinesWithoutAmount: Number(row.productLinesWithoutAmount),
        }));
    }

    async listOrderTurnoverFilterValues(
        kind: OrderFilterKind,
        from?: Date,
        to?: Date,
    ): Promise<OrderFilterValue[]> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const client = this.connection();
        const response = await new Promise<{
            values: Array<{ value: string; orderCount: string | number }>;
        }>((resolve, reject) => {
            client.ListOrderTurnoverFilterValues(
                {
                    kind: `ORDER_FILTER_KIND_${kind}`,
                    ...(from && to ? { from: toTimestamp(from), to: toTimestamp(to) } : {}),
                },
                metadata,
                { deadline: Date.now() + CALL_TIMEOUT_MS },
                (error, result) =>
                    error ? reject(toClientError(error)) : resolve(result ?? { values: [] }),
            );
        });
        return response.values.map(v => ({ value: v.value, orderCount: Number(v.orderCount) }));
    }

    private connection(): TurnoverClient {
        if (!this.client) {
            const Service = loadServiceConstructor();
            this.client = new Service(
                this.options.orderMetricsAddress as string,
                channelCredentials(this.options),
            ) as unknown as TurnoverClient;
        }
        return this.client;
    }
}
