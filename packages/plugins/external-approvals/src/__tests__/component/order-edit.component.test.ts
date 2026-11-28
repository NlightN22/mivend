import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { ApprovalState } from '../../approval-state';
import { reevaluateEditedOrder } from '../../order-edit-reevaluation.service';
import type { OrderFlowRow, OrderFlowStore } from '../../order-flow.store';

const ctx = {} as RequestContext;

function setup(approvalState: ApprovalState, over: Partial<OrderFlowRow> = {}) {
    const row: OrderFlowRow = {
        state: 'ArrangingPayment',
        approvalState,
        reservationState: 'AWAITING_CONFIRMATION',
        overLimitPlaced: true,
        ...over,
    };
    const store = {
        read: async () => row,
        inLock: async <T>(
            c: RequestContext,
            _id: number,
            work: (t: RequestContext) => Promise<T>,
        ) => work(c),
        write: vi.fn(async (_c: RequestContext, _id: number, state: ApprovalState) => {
            row.approvalState = state;
        }),
    } as unknown as OrderFlowStore;
    const requests = { ensureRequested: vi.fn().mockResolvedValue('created') };
    const run = (exceeded: boolean) =>
        reevaluateEditedOrder(store, { stillExceeded: async () => exceeded }, requests, ctx, 7);
    return { row, store, requests, run };
}

describe('order edited while held for credit', () => {
    it('asks for a new request version while still over the limit, leaving the state to the request service', async () => {
        const { requests, run } = setup('AWAITING_APPROVAL');
        expect(await run(true)).toBe('requested');
        expect(requests.ensureRequested).toHaveBeenCalledWith(ctx, 7);
    });

    it.each(['AWAITING_APPROVAL', 'NEEDS_MANAGER_DECISION', 'APPROVED'] as const)(
        'clears %s when the edit makes the order fit the limit',
        async state => {
            const { row, requests, run } = setup(state);
            expect(await run(false)).toBe('cleared');
            expect(row.approvalState).toBe('NOT_REQUIRED');
            expect(requests.ensureRequested).not.toHaveBeenCalled();
        },
    );

    it('does nothing for an order that was not over the limit at placement or is cancelled', async () => {
        for (const over of [{ overLimitPlaced: false }, { state: 'Cancelled' }]) {
            const { requests, run } = setup('AWAITING_APPROVAL', over);
            expect(await run(true)).toBe('skipped');
            expect(requests.ensureRequested).not.toHaveBeenCalled();
        }
    });

    it('does nothing when nothing was required and the edit still fits', async () => {
        const { store, run } = setup('NOT_REQUIRED');
        expect(await run(false)).toBe('skipped');
        expect(store.write).not.toHaveBeenCalled();
    });
});
