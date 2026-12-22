import { describe, expect, it } from 'vitest';

import { mergeOutboxHealth } from '../../outbox-health';
import type { OutboxHealthByEventType } from '../../outbox-health';

const row = (
    eventType: string,
    overrides: Partial<OutboxHealthByEventType> = {},
): OutboxHealthByEventType => ({
    eventType,
    pending: 0,
    failed: 0,
    skipped: 0,
    held: 0,
    oldestPendingAt: null,
    lastPublishedAt: null,
    lastError: null,
    lastErrorAt: null,
    lastSkipReason: null,
    stuck: 0,
    maxRetryCount: 0,
    nextRetryAt: null,
    attention: false,
    schemaSource: null,
    ...overrides,
});

describe('mergeOutboxHealth', () => {
    it('lists a registered type with zeros when the outbox has no rows for it', () => {
        expect(mergeOutboxHealth([], ['order.confirmed'])).toEqual([
            row('order.confirmed', { schemaSource: 'contract' }),
        ]);
    });

    it('keeps the database figures for a registered type', () => {
        const merged = mergeOutboxHealth(
            [row('order.confirmed', { skipped: 2 })],
            ['order.confirmed'],
        );
        expect(merged).toEqual([row('order.confirmed', { skipped: 2, schemaSource: 'contract' })]);
    });

    it('keeps a type that is in the outbox but no longer registered', () => {
        const merged = mergeOutboxHealth([row('legacy.event', { failed: 1 })], ['order.confirmed']);
        expect(merged.map(r => r.eventType)).toEqual(['legacy.event', 'order.confirmed']);
    });

    it('derives attention from the stuck count of the row', () => {
        const [stuck] = mergeOutboxHealth(
            [row('order.confirmed', { stuck: 2 })],
            ['order.confirmed'],
        );
        expect(stuck.attention).toBe(true);
        const [calm] = mergeOutboxHealth(
            [row('order.confirmed', { pending: 3 })],
            ['order.confirmed'],
        );
        expect(calm.attention).toBe(false);
    });
});
