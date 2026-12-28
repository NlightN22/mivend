import type { ExchangeStuckFact } from '@mivend/plugin-external-approvals';

import { inboxNeedsAttention } from './stream-health';
import type { IntegrationInboxBacklogByStream } from './integration-inbox-health.service';
import type { OutboxHealthByEventType } from './outbox-health';

const minutesSince = (at: Date | null, now: Date): number =>
    at ? Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000)) : 0;

export function stuckFacts(
    outbox: readonly OutboxHealthByEventType[],
    inbox: readonly IntegrationInboxBacklogByStream[],
    now: Date,
    inboxPendingOlderThanMinutes: number,
): ExchangeStuckFact[] {
    const outboxFacts = outbox
        .filter(row => row.stuck > 0)
        .map(row => ({
            subjectType: 'outbox' as const,
            name: row.eventType,
            stuckCount: row.stuck,
            maxRetryCount: row.maxRetryCount,
            oldestAgeMinutes: minutesSince(row.oldestPendingAt, now),
            lastError: row.lastError,
        }));
    const inboxFacts = inbox
        .filter(row => inboxNeedsAttention(row, now, inboxPendingOlderThanMinutes))
        .map(row => ({
            subjectType: 'inbox' as const,
            name: row.stream,
            stuckCount: Math.max(1, row.failed + row.pending),
            maxRetryCount: 0,
            oldestAgeMinutes: minutesSince(row.oldestPendingAt, now),
            lastError: null,
            changeKey: row.failed,
        }));
    return [...outboxFacts, ...inboxFacts];
}
