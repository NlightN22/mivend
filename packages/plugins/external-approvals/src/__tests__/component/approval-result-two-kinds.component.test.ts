import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { handleResultMessage } from '../../approval-result.service';
import { APPROVAL_ID, approvalEvent } from '../fixtures/approval-event';
import { MemoryStore } from '../fixtures/memory-result-store';

const FLOOR = 'price.below-floor';
const FLOOR_APPROVAL_ID = '7a1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const FLOOR_KEY = '88888888-2222-4333-8444-555555555555';
const ctx = {} as RequestContext;

const creditResult = (outcome: 'approved' | 'rejected', comment?: string) =>
    approvalEvent({
        payload: {
            outcome,
            decisions: [
                {
                    step: 's',
                    userId: 'u',
                    action: 'reject',
                    comment,
                    decidedAt: '2026-01-01T10:00:00Z',
                },
            ],
        },
    });
const floorResult = (outcome: 'approved' | 'rejected', entityVersion = 1) =>
    approvalEvent({
        entityVersion,
        causationId: FLOOR_KEY,
        payload: { approvalId: FLOOR_APPROVAL_ID, outcome },
    });

describe('result handler with credit and floor requests', () => {
    let store: MemoryStore;
    const bus = { publish: vi.fn(async () => undefined) };
    const run = (event: object, key = APPROVAL_ID) =>
        handleResultMessage(store, bus as never, ctx, {
            value: JSON.stringify(event),
            key,
            partition: 0,
            offset: String(Math.random()),
        });

    beforeEach(() => {
        store = new MemoryStore();
        store.addRequest(1, 'accepted', APPROVAL_ID);
        store.addRequest(1, 'accepted', FLOOR_APPROVAL_ID, FLOOR);
        store.requests[1].idempotencyKey = FLOOR_KEY;
    });

    it('keeps the order waiting after credit is approved while floor is open, approves after both', async () => {
        await run(creditResult('approved'));
        expect(store.order.state).toBe('AWAITING_APPROVAL');
        await run(floorResult('approved'), FLOOR_APPROVAL_ID);
        expect(store.order).toMatchObject({ state: 'APPROVED', reason: null });
    });

    it('an approved credit with a floor hold is not released: held for the manager with the reason', async () => {
        store.requests.splice(1, 1);
        store.holds = ['FLOOR_NO_MANAGER'];
        await run(creditResult('approved'));
        expect(store.order).toMatchObject({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'FLOOR_NO_MANAGER',
        });
    });

    it('a late rejection of a withdrawn request does not move the order', async () => {
        store.requests[0].cancelKey = '99999999-2222-4333-8444-555555555555';
        store.requests[0].cancelReason = 'The order was edited';
        expect(await run(creditResult('rejected'))).toBe('stale');
        expect(store.order.state).toBe('AWAITING_APPROVAL');
    });

    it('keeps the order waiting after floor is approved while credit is open', async () => {
        await run(floorResult('approved'), FLOOR_APPROVAL_ID);
        expect(store.order.state).toBe('AWAITING_APPROVAL');
    });

    it('a floor rejection wins over a credit approval and carries the floor reason code', async () => {
        await run(creditResult('approved'));
        await run(floorResult('rejected'), FLOOR_APPROVAL_ID);
        expect(store.order).toMatchObject({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'PRICE_BELOW_FLOOR',
        });
    });

    it('a credit rejection keeps its reason when the floor approval arrives later', async () => {
        await run(creditResult('rejected', 'no'));
        await run(floorResult('approved'), FLOOR_APPROVAL_ID);
        expect(store.order).toMatchObject({
            state: 'NEEDS_MANAGER_DECISION',
            reason: 'APPROVAL_REJECTED',
            detail: 'no',
        });
        expect(store.requests[1]).toMatchObject({ status: 'completed', outcome: 'approved' });
    });

    it('a stale floor version is ignored per kind and leaves credit untouched', async () => {
        store.addRequest(2, 'accepted', 'floor-2', FLOOR);
        expect(await run(floorResult('approved', 1), FLOOR_APPROVAL_ID)).toBe('stale');
        expect(store.order.state).toBe('AWAITING_APPROVAL');
        expect(store.requests[0].status).toBe('accepted');
    });

    it('two results of the two kinds arriving together give the approved aggregate', async () => {
        await Promise.all([
            run(creditResult('approved')),
            run(floorResult('approved'), FLOOR_APPROVAL_ID),
        ]);
        expect(store.order.state).toBe('APPROVED');
    });
});
