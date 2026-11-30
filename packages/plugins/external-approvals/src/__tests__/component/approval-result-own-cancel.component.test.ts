import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { handleResultMessage } from '../../approval-result.service';
import type { ResultMessage } from '../../approval-result.service';
import { MemoryStore } from '../fixtures/memory-result-store';
import { APPROVAL_ID, approvalEvent } from '../fixtures/approval-event';

const CANCEL_KEY = '33333333-2222-4333-8444-555555555555';
const ctx = {} as RequestContext;
const msg = (event: object): ResultMessage => ({
    value: JSON.stringify(event),
    key: APPROVAL_ID,
    partition: 0,
    offset: '1',
});
const cancelled = (causationId: string | undefined = CANCEL_KEY) =>
    approvalEvent({
        eventType: 'approval.cancelled',
        causationId,
        payload: { outcome: 'cancelled', decisions: [] },
    });

describe('result of a cancel this system requested', () => {
    let store: MemoryStore;
    const bus = { publish: vi.fn(async () => undefined) };
    const run = (m: ResultMessage) => handleResultMessage(store, bus as never, ctx, m);
    const cancel = { key: CANCEL_KEY, reason: 'The order was cancelled' };

    beforeEach(() => {
        store = new MemoryStore();
        bus.publish.mockClear();
    });

    it('completes the request as cancelled and leaves the order state alone', async () => {
        store.order = { state: 'NOT_REQUIRED', reason: null };
        store.addRequest(1, 'accepted', APPROVAL_ID, 'credit.limit-exceeded', cancel);
        expect(await run(msg(cancelled()))).toBe('applied');
        expect(store.requests[0]).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        expect(store.order).toEqual({ state: 'NOT_REQUIRED', reason: null });
        expect(store.results[0]).toMatchObject({
            status: 'applied',
            reason: 'cancelled by this system',
        });
        expect(bus.publish).not.toHaveBeenCalled();
    });

    it('is applied, not refused, when the cancel call already completed the request', async () => {
        store.order = { state: 'NOT_REQUIRED', reason: null };
        store.addRequest(1, 'completed', APPROVAL_ID, 'credit.limit-exceeded', cancel);
        store.requests[0].outcome = 'cancelled';
        expect(await run(msg(cancelled()))).toBe('applied');
        expect(store.order.state).toBe('NOT_REQUIRED');
    });

    it('a redelivery is a duplicate', async () => {
        store.addRequest(1, 'accepted', APPROVAL_ID, 'credit.limit-exceeded', cancel);
        const event = cancelled();
        await run(msg(event));
        expect(await run(msg(event))).toBe('duplicate');
    });

    it('a cancel of an older version after a new one was requested is stale', async () => {
        store.addRequest(1, 'accepted', APPROVAL_ID, 'credit.limit-exceeded', cancel);
        store.addRequest(2, 'accepted', null);
        expect(await run(msg(cancelled()))).toBe('stale');
    });

    it('a cancel the service made on its own still returns the order to the manager', async () => {
        store.addRequest(1, 'accepted', APPROVAL_ID);
        expect(await run(msg(cancelled('99999999-2222-4333-8444-555555555555')))).toBe('applied');
        expect(store.order).toMatchObject({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'APPROVAL_CANCELLED',
        });
    });

    it('accepts a cancelled event without a decisions list', async () => {
        store.order = { state: 'NOT_REQUIRED', reason: null };
        store.addRequest(1, 'accepted', APPROVAL_ID, 'credit.limit-exceeded', cancel);
        const event = cancelled() as { payload: { decisions?: unknown } };
        delete event.payload.decisions;
        expect(await run(msg(event))).toBe('applied');
    });
});
