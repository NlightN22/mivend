import * as grpc from '@grpc/grpc-js';
import { readFile } from 'node:fs/promises';

import type { AnalyticsPluginOptions } from '../types';
import { OrderMetricsError } from './order-metrics.types';
import type { OrderMetricsErrorKind } from './order-metrics.types';

export interface WireTimestamp {
    seconds: string | number;
    nanos: number;
}

const ERROR_KINDS: Record<number, OrderMetricsErrorKind> = {
    [grpc.status.UNAUTHENTICATED]: 'UNAUTHENTICATED',
    [grpc.status.INVALID_ARGUMENT]: 'INVALID_ARGUMENT',
    [grpc.status.PERMISSION_DENIED]: 'PERMISSION_DENIED',
    [grpc.status.RESOURCE_EXHAUSTED]: 'TOO_LARGE',
    [grpc.status.DEADLINE_EXCEEDED]: 'TIMEOUT',
    [grpc.status.ABORTED]: 'ABORTED',
};

export const toClientError = (error: grpc.ServiceError): OrderMetricsError =>
    new OrderMetricsError(
        ERROR_KINDS[error.code] ?? 'UNAVAILABLE',
        `order metrics call failed with status ${error.code}`,
    );

export const toTimestamp = (date: Date): WireTimestamp => ({
    seconds: String(Math.floor(date.getTime() / 1000)),
    nanos: (date.getTime() % 1000) * 1_000_000,
});

export const fromTimestamp = (value?: WireTimestamp | null): Date | null =>
    value ? new Date(Number(value.seconds) * 1000 + Math.floor(value.nanos / 1_000_000)) : null;

// Re-read on every call, so a key rotation needs no restart; the key itself never leaves this module's callers.
export async function readBearerKey(options: AnalyticsPluginOptions): Promise<string> {
    const { orderMetricsAddress, orderMetricsKeyFile } = options;
    if (!orderMetricsAddress || !orderMetricsKeyFile) {
        throw new OrderMetricsError('NOT_CONFIGURED', 'order metrics are not configured');
    }
    let key = '';
    try {
        key = (await readFile(orderMetricsKeyFile, 'utf8')).trim();
    } catch {
        throw new OrderMetricsError('NOT_CONFIGURED', 'order metrics key file is unreadable');
    }
    if (!key) throw new OrderMetricsError('NOT_CONFIGURED', 'order metrics key file is empty');
    return key;
}

export function channelCredentials(options: AnalyticsPluginOptions): grpc.ChannelCredentials {
    return (
        options.orderMetricsCredentials ??
        (options.orderMetricsInsecure
            ? grpc.credentials.createInsecure()
            : grpc.credentials.createSsl())
    );
}
