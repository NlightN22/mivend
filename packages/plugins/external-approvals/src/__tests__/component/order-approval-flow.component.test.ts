import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { ApprovalState } from '../../approval-state';
import {
    OrderApprovalFlowService,
    SqlReserveForApproval,
    releaseApproved,
} from '../../order-approval-flow.service';
import type { ReserveForApproval } from '../../order-approval-flow.service';
import type { OrderFlowRow, OrderFlowStore } from '../../order-flow.store';
import { ApprovalPendingError } from '@mivend/plugin-reservation';

const ctx = {} as RequestContext;

class MemoryFlowStore implements OrderFlowStore {
    reason: string | null = null;
    row: OrderFlowRow = {
        state: 'ArrangingPayment',
        approvalState: 'APPROVED',
        reservationState: 'AWAITING_CONFIRMATION',
        overLimitPlaced: true,
    };
    async read(): Promise<OrderFlowRow | null> {
        return this.row;
    }
    inLock<T>(c: RequestContext, _id: number, work: (t: RequestContext) => Promise<T>): Promise<T> {
        return work(c);
    }
    async write(
        _c: RequestContext,
        _id: number,
        state: ApprovalState,
        reason: string | null,
    ): Promise<void> {
        this.row = { ...this.row, approvalState: state };
        this.reason = reason;
    }
    async findApprovedHeld(): Promise<number[]> {
        return this.row.approvalState === 'APPROVED' &&
            this.row.reservationState === 'AWAITING_CONFIRMATION'
            ? [7]
            : [];
    }
}

function setup(reserveImpl?: () => Promise<unknown>) {
    const store = new MemoryFlowStore();
    const reserver: ReserveForApproval = {
        reserve: vi.fn(
            reserveImpl ??
                (async () => {
                    store.row = { ...store.row, reservationState: 'RESERVED' };
                    return [];
                }),
        ),
        applyWaitingTerm: vi.fn().mockResolvedValue(false),
        recordFailure: vi.fn().mockResolvedValue(undefined),
    };
    const cancel = { cancelOpen: vi.fn().mockResolvedValue(undefined) };
    const flow = new OrderApprovalFlowService(store as never, reserver as never, cancel as never);
    return { store, reserver, flow, cancel };
}

describe('release on approval', () => {
    it('reserves with a waiting approved term instead of the default days', async () => {
        const reservations = { reserveOrder: vi.fn().mockResolvedValue([]) };
        const terms = {
            applyWaiting: vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false),
        };
        const reserver = new SqlReserveForApproval(
            reservations as never,
            {} as never,
            { defaultReservationDays: () => 3 } as never,
            terms as never,
        );
        await reserver.reserve(ctx, 7);
        expect(reservations.reserveOrder).not.toHaveBeenCalled();
        await reserver.reserve(ctx, 7);
        expect(reservations.reserveOrder).toHaveBeenCalledWith(ctx, 7, 3, 'external-approval');
    });

    it('still applies a waiting term when another trigger reserved the order first', async () => {
        const { store, reserver } = setup();
        store.row = { ...store.row, reservationState: 'RESERVED' };
        expect(await releaseApproved(store, reserver, ctx, 7)).toBe('skipped');
        expect(reserver.applyWaitingTerm).toHaveBeenCalledWith(ctx, 7);
        expect(reserver.reserve).not.toHaveBeenCalled();
    });

    it('reserves an approved held order once, a redelivery is a no-op', async () => {
        const { store, reserver } = setup();
        expect(await releaseApproved(store, reserver, ctx, 7)).toBe('released');
        expect(await releaseApproved(store, reserver, ctx, 7)).toBe('skipped');
        expect(reserver.reserve).toHaveBeenCalledTimes(1);
    });

    it.each(['AWAITING_APPROVAL', 'NEEDS_MANAGER_DECISION', 'NOT_REQUIRED'] as const)(
        'does nothing when the stored state is %s',
        async approvalState => {
            const { store, reserver } = setup();
            store.row.approvalState = approvalState;
            expect(await releaseApproved(store, reserver, ctx, 7)).toBe('skipped');
            expect(reserver.reserve).not.toHaveBeenCalled();
        },
    );

    it('does not reserve a cancelled order', async () => {
        const { store, reserver } = setup();
        store.row.state = 'Cancelled';
        expect(await releaseApproved(store, reserver, ctx, 7)).toBe('skipped');
    });

    it('records an expected reserve failure on the order instead of throwing', async () => {
        const { store, reserver } = setup(async () => {
            throw new ApprovalPendingError();
        });
        expect(await releaseApproved(store, reserver, ctx, 7)).toBe('failed');
        expect(reserver.recordFailure).toHaveBeenCalledTimes(1);
        expect(store.row.approvalState).toBe('APPROVED');
    });

    it('rethrows an unexpected failure', async () => {
        const { store, reserver } = setup(async () => {
            throw new Error('db down');
        });
        await expect(releaseApproved(store, reserver, ctx, 7)).rejects.toThrow('db down');
    });

    it('event lost: the sweep finds the approved held order and releases it', async () => {
        const { flow, reserver } = setup();
        expect(await flow.sweepApprovedHeld(ctx)).toBe(1);
        expect(await flow.sweepApprovedHeld(ctx)).toBe(0);
        expect(reserver.reserve).toHaveBeenCalledTimes(1);
    });
});

describe('no manager override', () => {
    it('a held order is never turned into APPROVED by the flow', async () => {
        const { store, flow, reserver } = setup();
        store.row.approvalState = 'NEEDS_MANAGER_DECISION';
        expect(await flow.sweepApprovedHeld(ctx)).toBe(0);
        expect(store.row.approvalState).toBe('NEEDS_MANAGER_DECISION');
        expect(reserver.reserve).not.toHaveBeenCalled();
    });
});

describe('cancelled order', () => {
    it.each(['AWAITING_APPROVAL', 'NEEDS_MANAGER_DECISION'] as const)(
        '%s returns to NOT_REQUIRED',
        async approvalState => {
            const { store, flow } = setup();
            store.row.approvalState = approvalState;
            expect(await flow.applyCancelled(ctx, 7)).toBe(true);
            expect(store.row.approvalState).toBe('NOT_REQUIRED');
        },
    );

    it('leaves APPROVED alone but still cancels the open requests', async () => {
        const { flow, cancel } = setup();
        expect(await flow.applyCancelled(ctx, 7)).toBe(false);
        expect(cancel.cancelOpen).toHaveBeenCalledWith(ctx, 7, 'The order was cancelled');
    });

    it('cancels the open requests together with the state change', async () => {
        const { store, flow, cancel } = setup();
        store.row.approvalState = 'AWAITING_APPROVAL';
        await flow.applyCancelled(ctx, 7);
        expect(cancel.cancelOpen).toHaveBeenCalledTimes(1);
    });
});

describe('confirmation gate error', () => {
    it('is a typed not-eligible error', () => {
        expect(new ApprovalPendingError().approvalCode).toBe('APPROVAL_PENDING');
        expect(new ApprovalPendingError('APPROVAL_NOT_PASSED').message).toContain(
            'change the order',
        );
    });
});
