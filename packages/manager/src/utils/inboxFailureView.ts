import type {
    FailedIntegrationInboxEvent,
    FailedIntegrationInboxStreamSummary,
} from '../api/integration-health';

const DAY_MS = 86_400_000;

export function failureAgeDays(firstFailedAt: string | null, now: number): number | null {
    if (!firstFailedAt) return null;
    return Math.max(0, Math.floor((now - new Date(firstFailedAt).getTime()) / DAY_MS));
}

export function sortByLastAttempt(
    events: FailedIntegrationInboxEvent[],
): FailedIntegrationInboxEvent[] {
    return [...events].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
}

export interface StreamSummaryRow {
    stream: string;
    failedCount: number;
    oldestFailedAt: string | null;
    oldestAgeDays: number | null;
}

export function toSummaryRows(
    summary: FailedIntegrationInboxStreamSummary[],
    now: number,
): StreamSummaryRow[] {
    return summary.map(item => ({
        ...item,
        oldestAgeDays: failureAgeDays(item.oldestFailedAt, now),
    }));
}
