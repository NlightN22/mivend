import { fetchOutboxHealth, fetchStreamHealth } from './exchangeHealth';
import { formatAge } from './exchangeHealthView';
import type { AgeUnits } from './exchangeHealthView';

export interface AttentionItem {
    key: string;
    name: string;
    count: number;
    pending: number;
    retries: number;
    age: string;
    error: string | null;
}

export interface ExchangeAttention {
    unsent: AttentionItem[];
    outbound: AttentionItem[];
    inbound: AttentionItem[];
}

// Only rows the server marked as needing a person; the thresholds are the server's rule rows.
export async function fetchExchangeAttention(units: AgeUnits): Promise<ExchangeAttention> {
    const [outbox, streams] = await Promise.all([fetchOutboxHealth(), fetchStreamHealth()]);
    const now = Date.now();
    return {
        unsent: outbox.integrationUnsentOrderHealth
            .filter(r => r.attention)
            .map(r => ({
                key: r.kind,
                name: r.kind,
                count: r.stuck,
                pending: r.count,
                retries: 0,
                age: formatAge(r.oldestAt, now, units),
                error: null,
            })),
        outbound: outbox.integrationOutboxHealth
            .filter(r => r.attention)
            .map(r => ({
                key: r.eventType,
                name: r.eventType,
                count: r.stuck,
                pending: r.pending,
                retries: r.maxRetryCount,
                age: formatAge(r.oldestPendingAt, now, units),
                error: r.lastError,
            })),
        inbound: streams.integrationStreamHealth.streams
            .filter(s => s.attention)
            .map(s => ({
                key: s.stream,
                name: s.stream,
                count: s.failed,
                pending: s.pending,
                retries: 0,
                age: formatAge(s.oldestPendingAt, now, units),
                error: null,
            })),
    };
}
