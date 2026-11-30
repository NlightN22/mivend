import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { MANAGER_OVERRIDE_APPROVAL_CODE } from '../../approval-state';
import type { ApprovalState } from '../../approval-state';
import { OrderApprovalFlowService, releaseApproved } from '../../order-approval-flow.service';
import type { ReserveForApproval } from '../../order-approval-flow.service';
import type { OrderFlowRow, OrderFlowStore } from '../../order-flow.store';
import { ApprovalPendingError, InsufficientStockError } from '@mivend/plugin-reservation';

const ctx = {} as RequestContext;

class MemoryFlowStore implements OrderFlowStore {
    row: OrderFlowRow = {
        state: 'ArrangingPayment',
        approvalState: 'APPROVED',
        reservationState: 'AWAITING_CONFIRMATION',
        overLimitPlaced: true,
    };
    manual = false;
    admin: string | null = '42';
    reason: string | null = null;
    overrides: Array<string | null> = [];
    async read(): Promise<OrderFlowRow | null> {
        return this.row;
    }
    async manualReservation(): Promise<{ administratorId: string | null } | null> {
        return this.manual ? { administratorId: this.admin } : null;
    }
    async recordOverride(_c: RequestContext, _id: number, administratorId: string | null) {
        this.overrides.push(administratorId);
    }
    async findManualHeld(): Promise<number[]> {
        return this.row.approvalState === 'NEEDS_MANAGER_DECISION' && this.manual ? [7] : [];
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
        recordFailure: vi.fn().mockResolvedValue(undefined),
    };
    const published: unknown[] = [];
    const notes: unknown[] = [];
    const cancel = { cancelOpen: vi.fn().mockResolvedValue(undefined) };
    const flow = new OrderApprovalFlowService(
        store as never,
        reserver as never,
        { publish: async (e: unknown) => void published.push(e) } as never,
        { createHistoryEntryForOrder: async (input: unknown) => void notes.push(input) } as never,
        cancel as never,
    );
    return { store, reserver, flow, published, notes, cancel };
}

describe('release on approval', () => {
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

    it('records a stock shortage on the order instead of throwing', async () => {
        const { store, reserver } = setup(async () => {
            throw new InsufficientStockError([]);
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

describe('manager override', () => {
    it('a manual reservation turns NEEDS_MANAGER_DECISION into APPROVED and publishes once', async () => {
        const { store, flow, published } = setup();
        store.row.approvalState = 'NEEDS_MANAGER_DECISION';
        store.manual = true;
        expect(await flow.applyManagerOverride(ctx, 7)).toBe(true);
        expect(await flow.applyManagerOverride(ctx, 7)).toBe(false);
        expect(store.row.approvalState).toBe('APPROVED');
        expect(published).toHaveLength(1);
    });

    it('override is visible as override: stable reason code, actor on the request and an order note', async () => {
        const { store, flow, notes } = setup();
        store.row.approvalState = 'NEEDS_MANAGER_DECISION';
        store.manual = true;
        await flow.applyManagerOverride(ctx, 7);
        expect(store.reason).toBe(MANAGER_OVERRIDE_APPROVAL_CODE);
        expect(store.overrides).toEqual(['42']);
        await flow.applyManagerOverride(ctx, 7);
        expect(store.overrides).toHaveLength(1);
        expect(notes).toHaveLength(1);
        expect(JSON.stringify(notes[0])).toContain('administrator 42');
    });

    it('event lost: the sweep applies the override from the stored state, once', async () => {
        const { store, flow, published } = setup();
        store.row.approvalState = 'NEEDS_MANAGER_DECISION';
        store.manual = true;
        expect(await flow.sweepManualHeld(ctx)).toBe(1);
        expect(await flow.sweepManualHeld(ctx)).toBe(0);
        expect(store.row.approvalState).toBe('APPROVED');
        expect(published).toHaveLength(1);
    });

    it('the sweep leaves an order without a manual reservation alone', async () => {
        const { store, flow } = setup();
        store.row.approvalState = 'NEEDS_MANAGER_DECISION';
        expect(await flow.sweepManualHeld(ctx)).toBe(0);
        expect(store.row.approvalState).toBe('NEEDS_MANAGER_DECISION');
    });

    it('does nothing without a manual reservation or outside NEEDS_MANAGER_DECISION', async () => {
        const { store, flow, published } = setup();
        store.row.approvalState = 'NEEDS_MANAGER_DECISION';
        expect(await flow.applyManagerOverride(ctx, 7)).toBe(false);
        store.manual = true;
        store.row.approvalState = 'AWAITING_APPROVAL';
        expect(await flow.applyManagerOverride(ctx, 7)).toBe(false);
        expect(published).toHaveLength(0);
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
    });
});
