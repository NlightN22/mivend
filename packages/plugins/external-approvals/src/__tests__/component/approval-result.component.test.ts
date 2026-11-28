import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { handleResultMessage } from '../../approval-result.service';
import type { ResultMessage } from '../../approval-result.service';
import type { ApprovalState } from '../../approval-state';
import { OrderApprovalResolvedEvent } from '../../order-approval-resolved.event';
import type { NewResultRow, RequestRow, ResultStore, ResultTx } from '../../result-store';
import {
    APPROVAL_ID,
    IDEMPOTENCY_KEY,
    ORDER_UUID,
    approvalEvent,
} from '../fixtures/approval-event';

class MemoryStore implements ResultStore {
    requests: Array<
        RequestRow & { idempotencyKey: string; outcome?: string; outcomeReason?: string | null }
    > = [];
    results: NewResultRow[] = [];
    order: { state: ApprovalState; reason: string | null; detail?: string | null } = {
        state: 'AWAITING_APPROVAL',
        reason: null,
    };
    private queue: Promise<unknown> = Promise.resolve();

    addRequest(version: number, status: RequestRow['status'], approvalId: string | null): void {
        this.requests.push({
            id: version,
            uuid: `req-${version}`,
            orderId: 7,
            orderUuid: ORDER_UUID,
            approvalType: 'credit.limit-exceeded',
            version,
            status,
            approvalId,
            idempotencyKey: IDEMPOTENCY_KEY,
        });
    }
    private find(approvalId: string, causationId?: string) {
        return (
            this.requests
                .filter(r => r.approvalId === approvalId || r.idempotencyKey === causationId)
                .sort((a, b) => b.version - a.version)[0] ?? null
        );
    }
    async findOrderId(
        _c: RequestContext,
        approvalId: string,
        causationId?: string,
    ): Promise<number | null> {
        return this.find(approvalId, causationId)?.orderId ?? null;
    }
    async insertResult(_c: RequestContext, row: NewResultRow): Promise<boolean> {
        if (this.results.some(r => r.eventId === row.eventId)) return false;
        this.results.push(row);
        return true;
    }
    inOrderLock<T>(
        _c: RequestContext,
        _id: number,
        work: (tx: ResultTx) => Promise<T>,
    ): Promise<T> {
        const run = this.queue.then(() => work(this.tx()));
        this.queue = run.catch(() => undefined);
        return run;
    }
    private tx(): ResultTx {
        return {
            findRequest: async (a, c) => this.find(a, c),
            currentVersion: async () => Math.max(...this.requests.map(r => r.version)),
            insertResult: row => this.insertResult({} as RequestContext, row),
            completeRequest: async input => {
                const r = this.requests.find(x => x.id === input.id)!;
                if (r.status === 'completed') return false;
                Object.assign(r, {
                    status: 'completed',
                    approvalId: input.approvalId,
                    outcome: input.outcome,
                    outcomeReason: input.reason,
                });
                return true;
            },
            orderApprovalState: async () => this.order.state,
            writeOrderState: async (_id, state, reason, detail) =>
                void (this.order = { state, reason, detail }),
        };
    }
}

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
