import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { handleResultMessage } from '../../approval-result.service';
import type { ResultMessage } from '../../approval-result.service';
import { OrderApprovalResolvedEvent } from '../../order-approval-resolved.event';
import { MemoryStore } from '../fixtures/memory-result-store';
import { APPROVAL_ID, approvalEvent } from '../fixtures/approval-event';

const ctx = {} as RequestContext;
const msg = (event: object | null, offset = '1'): ResultMessage => ({
    value: event ? JSON.stringify(event) : null,
    key: APPROVAL_ID,
    partition: 0,
    offset,
});

describe('handleResultMessage', () => {
    let store: MemoryStore;
    let published: unknown[];
    const bus = { publish: vi.fn(async (e: unknown) => void published.push(e)) };
    const run = (m: ResultMessage) => handleResultMessage(store, bus as never, ctx, m);

    beforeEach(() => {
        store = new MemoryStore();
        published = [];
        store.addRequest(1, 'accepted', APPROVAL_ID);
    });

    it('applies an approval: request completed, order APPROVED, one event', async () => {
        expect(await run(msg(approvalEvent()))).toBe('applied');
        expect(store.requests[0]).toMatchObject({ status: 'completed', outcome: 'approved' });
        expect(store.order).toEqual({ state: 'APPROVED', reason: null, detail: null });
        expect(published).toHaveLength(1);
        expect(published[0]).toBeInstanceOf(OrderApprovalResolvedEvent);
    });

    it('sends a rejection to the manager with the decision comment, never cancelling', async () => {
        const event = approvalEvent({
            eventType: 'approval.completed',
            payload: {
                outcome: 'rejected',
                decisions: [
                    {
                        step: 's',
                        userId: 'u',
                        action: 'reject',
                        comment: 'over the limit',
                        decidedAt: '2026-01-01T10:00:00Z',
                    },
                ],
            },
        });
        await run(msg(event));
        expect(store.order).toEqual({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'APPROVAL_REJECTED',
            detail: 'over the limit',
        });
    });

    it('treats a redelivery of the same eventId as no further effect', async () => {
        const event = approvalEvent();
        await run(msg(event));
        expect(await run(msg(event, '2'))).toBe('duplicate');
        expect(store.results).toHaveLength(1);
        expect(published).toHaveLength(1);
    });

    it('records a second result for an already completed request as rejected, once applied', async () => {
        await run(msg(approvalEvent()));
        expect(await run(msg(approvalEvent({ payload: { outcome: 'rejected' } })))).toBe(
            'rejected',
        );
        expect(store.results.map(r => r.status)).toEqual(['applied', 'rejected']);
        expect(store.order.state).toBe('APPROVED');
        expect(published).toHaveLength(1);
    });

    it('refuses an older version once a newer request exists and touches nothing else', async () => {
        store.addRequest(2, 'accepted', 'approval-2');
        expect(await run(msg(approvalEvent()))).toBe('stale');
        expect(store.results[0]).toMatchObject({ status: 'stale', entityVersion: 1 });
        expect(store.requests[0].status).toBe('accepted');
        expect(store.order.state).toBe('AWAITING_APPROVAL');
        expect(published).toHaveLength(0);
    });

    it('refuses a result whose version does not match the found request', async () => {
        expect(await run(msg(approvalEvent({ entityVersion: 5 })))).toBe('stale');
        expect(store.requests[0].status).toBe('accepted');
    });

    it('keeps the raw body of rejected results only', async () => {
        await run({ ...msg(null), value: 'not json', offset: '9' });
        const duplicateOfApplied = approvalEvent({ payload: { outcome: 'rejected' } });
        await run(msg(approvalEvent()));
        await run(msg(duplicateOfApplied, '2'));
        expect(store.results.map(r => [r.status, r.rawPayload ?? null])).toEqual([
            ['rejected', 'not json'],
            ['applied', null],
            ['rejected', JSON.stringify(duplicateOfApplied)],
        ]);
    });

    it('stores an unknown approval as foreign and garbage or a null value as rejected rows', async () => {
        const unknown = approvalEvent({ causationId: 'other', payload: { approvalId: 'nope' } });
        expect(await run(msg(unknown))).toBe('foreign');
        expect(await run({ ...msg(null), offset: '8' })).toBe('rejected');
        expect(await run({ ...msg(null), value: 'not json', offset: '9' })).toBe('rejected');
        expect(store.results.map(r => r.status)).toEqual(['foreign', 'rejected', 'rejected']);
        expect(store.results[0].approvalId).toBe('nope');
        expect(store.order.state).toBe('AWAITING_APPROVAL');
    });

    it('leaves a late approved alone, completes the request and records why', async () => {
        store.order = { state: 'NEEDS_MANAGER_DECISION', reason: 'x' };
        await run(msg(approvalEvent()));
        expect(store.order.state).toBe('NEEDS_MANAGER_DECISION');
        expect(store.results[0].reason).toBe('approved but the order awaits a manager decision');
    });

    it('applies a result that arrives while the request is still sent and stores the approvalId', async () => {
        store.requests[0].status = 'sent';
        store.requests[0].approvalId = null;
        expect(await run(msg(approvalEvent()))).toBe('applied');
        expect(store.requests[0]).toMatchObject({ status: 'completed', approvalId: APPROVAL_ID });
    });

    it('applies two concurrent results of the same approval once', async () => {
        const outcomes = await Promise.all([
            run(msg(approvalEvent({ payload: { outcome: 'approved' } }))),
            run(msg(approvalEvent({ payload: { outcome: 'rejected' } }), '2')),
        ]);
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(published).toHaveLength(1);
    });

    it('does not change the order state when it is no longer awaiting', async () => {
        store.order = { state: 'NEEDS_MANAGER_DECISION', reason: 'delivery failed' };
        await run(msg(approvalEvent()));
        expect(store.requests[0].status).toBe('completed');
        expect(store.order.reason).toBe('delivery failed');
    });
});
