import { Inject, Injectable } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as protobuf from 'protobufjs';

import { TIMESTAMP_PROTO } from '../order-analytics/order-metrics.proto';
import {
    channelCredentials,
    fromTimestamp,
    readBearerKey,
    toClientError,
    toTimestamp,
} from '../order-analytics/order-metrics-grpc';
import type { WireTimestamp } from '../order-analytics/order-metrics-grpc';
import { ANALYTICS_PLUGIN_OPTIONS } from '../types';
import type { AnalyticsPluginOptions } from '../types';
import { SALES_LINES_PROTO } from './sales-lines.proto';

const CALL_TIMEOUT_MS = 30_000;
export const SALES_LINES_PAGE_SIZE = 5_000;

export interface SalesLinesRequest {
    from?: Date;
    to?: Date;
    counterpartySets: Array<{ setId: string; counterpartyIds: string[] }>;
    productIds: string[];
    manufacturerIds: string[];
    productCategoryIds: string[];
    organizationIds: string[];
    documentIds: string[];
    pageToken: string;
}

export interface SalesLineRow {
    setId: string;
    documentId: string;
    documentType: 'SALE' | 'RETURN';
    documentNumber: string;
    documentDate: Date | null;
    baseDocumentId: string;
    productId: string;
    currency: string;
    quantity: string;
    quantityUnknown: boolean;
    amount: string;
    amountUnknown: boolean;
    weightKg: string;
    weightUnknown: boolean;
}

export interface SalesLinesPage {
    lines: SalesLineRow[];
    nextPageToken: string;
}

interface WireLine {
    setId: string;
    documentId: string;
    documentType: string;
    documentNumber: string;
    documentDate?: WireTimestamp | null;
    baseDocumentId: string;
    productId: string;
    currency: string;
    quantity: string;
    quantityUnknown: boolean;
    amount: string;
    amountUnknown: boolean;
    weightKg: string;
    weightUnknown: boolean;
}

type LinesClient = grpc.Client & {
    ListSalesLines: (
        request: object,
        metadata: grpc.Metadata,
        options: grpc.CallOptions,
        callback: (
            error: grpc.ServiceError | null,
            response?: { lines: WireLine[]; nextPageToken: string },
        ) => void,
    ) => void;
};

function loadServiceConstructor(): grpc.ServiceClientConstructor {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(SALES_LINES_PROTO, root);
    const definition = protoLoader.fromJSON(root.toJSON(), {
        longs: String,
        enums: String,
        defaults: true,
    });
    const loaded = grpc.loadPackageDefinition(definition) as unknown as {
        analytics: { v1: { SalesLinesService: grpc.ServiceClientConstructor } };
    };
    return loaded.analytics.v1.SalesLinesService;
}

// One page per call; SalesLinesAdapter owns the windows, the paging budget and the conditions.
@Injectable()
export class SalesLinesClient {
    private client: LinesClient | null = null;

    constructor(
        @Inject(ANALYTICS_PLUGIN_OPTIONS) private readonly options: AnalyticsPluginOptions,
    ) {}

    async listSalesLines(request: SalesLinesRequest): Promise<SalesLinesPage> {
        const key = await readBearerKey(this.options);
        const metadata = new grpc.Metadata();
        metadata.set('authorization', `Bearer ${key}`);
        const client = this.connection();
        const response = await new Promise<{ lines: WireLine[]; nextPageToken: string }>(
            (resolve, reject) => {
                client.ListSalesLines(
                    {
                        ...(request.from ? { from: toTimestamp(request.from) } : {}),
                        ...(request.to ? { to: toTimestamp(request.to) } : {}),
                        counterpartySets: request.counterpartySets,
                        productIds: request.productIds,
                        manufacturerIds: request.manufacturerIds,
                        productCategoryIds: request.productCategoryIds,
                        organizationIds: request.organizationIds,
                        documentIds: request.documentIds,
                        pageSize: SALES_LINES_PAGE_SIZE,
                        pageToken: request.pageToken,
                    },
                    metadata,
                    { deadline: Date.now() + CALL_TIMEOUT_MS },
                    (error, result) =>
                        error
                            ? reject(toClientError(error))
                            : resolve(result ?? { lines: [], nextPageToken: '' }),
                );
            },
        );
        return {
            nextPageToken: response.nextPageToken,
            lines: response.lines.map(line => ({
                setId: line.setId,
                documentId: line.documentId,
                documentType:
                    line.documentType === 'SALES_LINE_DOCUMENT_TYPE_RETURN' ? 'RETURN' : 'SALE',
                documentNumber: line.documentNumber,
                documentDate: fromTimestamp(line.documentDate),
                baseDocumentId: line.baseDocumentId,
                productId: line.productId,
                currency: line.currency,
                quantity: line.quantity,
                quantityUnknown: line.quantityUnknown,
                amount: line.amount,
                amountUnknown: line.amountUnknown,
                weightKg: line.weightKg,
                weightUnknown: line.weightUnknown,
            })),
        };
    }

    private connection(): LinesClient {
        if (!this.client) {
            const Service = loadServiceConstructor();
            this.client = new Service(
                this.options.orderMetricsAddress as string,
                channelCredentials(this.options),
            ) as unknown as LinesClient;
        }
        return this.client;
    }
}
