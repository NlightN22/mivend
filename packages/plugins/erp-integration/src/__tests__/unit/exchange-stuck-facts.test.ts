import { describe, expect, it } from 'vitest';

import { stuckFacts } from '../../exchange-stuck-facts';
import type { OutboxHealthByEventType } from '../../outbox-health';

const now = new Date('2026-12-22T10:00:00Z');
const outboxRow = (over: Partial<OutboxHealthByEventType>): OutboxHealthByEventType =>
    ({
        eventType: 'OrderSubmitted',
        stuck: 0,
        maxRetryCount: 0,
        oldestPendingAt: null,
        lastError: null,
        ...over,
    }) as OutboxHealthByEventType;
const inboxRow = (over: Record<string, unknown>) => ({
    stream: 'product',
    pending: 0,
    processing: 0,
    failed: 0,
    dependencyMissing: 0,
    replayPending: 0,
    oldestPendingAt: null,
    ...over,
});

describe('stuck exchange facts', () => {
    it('reports only types with stuck rows, with age and retries', () => {
        const facts = stuckFacts(
            [
                outboxRow({}),
                outboxRow({
                    eventType: 'OrderCancelled',
                    stuck: 2,
                    maxRetryCount: 6,
                    oldestPendingAt: new Date('2026-12-22T08:30:00Z'),
                    lastError: 'down',
                }),
            ],
            [],
            now,
            30,
        );
        expect(facts).toEqual([
            {
                subjectType: 'outbox',
                name: 'OrderCancelled',
                stuckCount: 2,
                maxRetryCount: 6,
                oldestAgeMinutes: 90,
                lastError: 'down',
            },
        ]);
    });

    it('reports an inbox stream with a failed row or an old pending row only', () => {
        const facts = stuckFacts(
            [],
            [
                inboxRow({
                    stream: 'calm',
                    pending: 2,
                    oldestPendingAt: new Date('2026-12-22T09:50:00Z'),
                }),
                inboxRow({ stream: 'failed', failed: 1 }),
                inboxRow({
                    stream: 'old',
                    pending: 4,
                    oldestPendingAt: new Date('2026-12-22T09:00:00Z'),
                }),
            ] as never,
            now,
            30,
        );
        expect(facts.map(f => [f.name, f.stuckCount, f.oldestAgeMinutes])).toEqual([
            ['failed', 1, 0],
            ['old', 4, 60],
        ]);
    });
});
