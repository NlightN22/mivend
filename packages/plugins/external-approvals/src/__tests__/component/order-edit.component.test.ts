import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { ApprovalState } from '../../approval-state';
import { reevaluateEditedOrder } from '../../order-edit-reevaluation.service';
import type { OrderFlowRow, OrderFlowStore } from '../../order-flow.store';

const ctx = {} as RequestContext;

function setup(
    approvalState: ApprovalState,
    over: Partial<OrderFlowRow> = {},
    otherRequired = false,
    withdraw: string[] = [],
) {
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
    const cancel = { cancelOpen: vi.fn().mockResolvedValue(undefined) };
    const holds = { renewHold: vi.fn(), releaseUnlessTermWaits: vi.fn() };
    const assessment = {
        stillExceeded: async () => exceeded,
        plan: async (_c: unknown, _i: number, creditRequired: boolean) => ({
            active: otherRequired || creditRequired,
            withdraw,
        }),
    };
    let exceeded = false;
    const run = (value: boolean) => {
        exceeded = value;
        return reevaluateEditedOrder(store, assessment, requests, cancel, holds, ctx, 7);
    };
    return { row, store, requests, cancel, holds, run };
}

describe('order edited while held for credit', () => {
    it('renews the soft hold only for a new request version, and releases it once nothing is required', async () => {
        const changed = setup('AWAITING_APPROVAL');
        await changed.run(true);
        expect(changed.holds.renewHold).toHaveBeenCalledWith(ctx, 7);

        const same = setup('AWAITING_APPROVAL');
        same.requests.ensureRequested.mockResolvedValue('unchanged');
        await same.run(true);
        expect(same.holds.renewHold).not.toHaveBeenCalled();
        expect(same.holds.releaseUnlessTermWaits).not.toHaveBeenCalled();

        const cleared = setup('AWAITING_APPROVAL');
        await cleared.run(false);
        expect(cleared.holds.releaseUnlessTermWaits).toHaveBeenCalledWith(ctx, 7);
    });

    it('asks for a new request version while still over the limit, leaving the state to the request service', async () => {
        const { requests, run } = setup('AWAITING_APPROVAL');
        expect(await run(true)).toBe('requested');
        expect(requests.ensureRequested).toHaveBeenCalledWith(ctx, 7, new Set());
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

    it('does nothing for a cancelled order or one not over the limit at placement', async () => {
        for (const over of [{ overLimitPlaced: false }, { state: 'Cancelled' }]) {
            const { requests, run } = setup('NOT_REQUIRED', over);
            expect(await run(true)).toBe('skipped');
            expect(requests.ensureRequested).not.toHaveBeenCalled();
        }
    });

    it('re-evaluates a floor-only order: another kind still required keeps it requested', async () => {
        const { requests, run } = setup('AWAITING_APPROVAL', { overLimitPlaced: false }, true);
        expect(await run(false)).toBe('requested');
        expect(requests.ensureRequested).toHaveBeenCalledWith(ctx, 7, new Set());
    });

    it('withdraws the open requests of a kind that dropped out while another stays', async () => {
        const { requests, cancel, run } = setup('AWAITING_APPROVAL', {}, true, [
            'credit.limit-exceeded',
        ]);
        expect(await run(false)).toBe('requested');
        expect(cancel.cancelOpen).toHaveBeenCalledWith(
            ctx,
            7,
            'The order was edited and no approval is required any more',
            'credit.limit-exceeded',
        );
        expect(requests.ensureRequested).toHaveBeenCalledWith(
            ctx,
            7,
            new Set(['credit.limit-exceeded']),
        );
    });

    it('clears a floor-only order once no kind is required any more', async () => {
        const { row, run } = setup('NEEDS_MANAGER_DECISION', { overLimitPlaced: false });
        expect(await run(false)).toBe('cleared');
        expect(row.approvalState).toBe('NOT_REQUIRED');
    });

    it('cancels the open requests when the edit leaves nothing required, and only then', async () => {
        const cleared = setup('AWAITING_APPROVAL');
        await cleared.run(false);
        expect(cleared.cancel.cancelOpen).toHaveBeenCalledWith(
            ctx,
            7,
            'The order was edited and no approval is required any more',
        );
        const kept = setup('AWAITING_APPROVAL', {}, true);
        await kept.run(false);
        const skipped = setup('NOT_REQUIRED');
        await skipped.run(false);
        expect(kept.cancel.cancelOpen).not.toHaveBeenCalled();
        expect(skipped.cancel.cancelOpen).not.toHaveBeenCalled();
    });

    it('keeps the order when credit is cleared but another kind is still required', async () => {
        const { row, run } = setup('AWAITING_APPROVAL', {}, true);
        expect(await run(false)).toBe('requested');
        expect(row.approvalState).toBe('AWAITING_APPROVAL');
    });

    it('does nothing when nothing was required and the edit still fits', async () => {
        const { store, run } = setup('NOT_REQUIRED');
        expect(await run(false)).toBe('skipped');
        expect(store.write).not.toHaveBeenCalled();
    });
});
