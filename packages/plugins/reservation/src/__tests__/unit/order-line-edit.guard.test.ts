import { describe, expect, it, vi } from 'vitest';
import type { Order, RequestContext } from '@vendure/core';

import { OrderLineEditGuard } from '../../order-line-edit.guard';

const ctx = {} as RequestContext;

function build(): { guard: OrderLineEditGuard; release: ReturnType<typeof vi.fn> } {
    const release = vi.fn(async () => undefined);
    const guard = new OrderLineEditGuard(
        { dictionary: async () => new Map() } as never,
        { findForOrder: async () => [{ status: 'active' }], releaseReservations: release } as never,
        {
            get: () => ({ submissionState: async () => 'none', skipPendingSubmission: vi.fn() }),
        } as never,
        {} as never,
    );
    return { guard, release };
}

const placed = (state: string): Order =>
    ({ id: 1, active: false, state, customFields: {} }) as unknown as Order;

describe('OrderLineEditGuard', () => {
    it('refuses a cancelled order on both entry points', async () => {
        const { guard } = build();
        await expect(guard.assertEditable(ctx, placed('Cancelled'))).rejects.toThrow('cancelled');
        await expect(guard.assertStageEditable(ctx, placed('Cancelled'))).rejects.toThrow(
            'cancelled',
        );
    });

    it('releases an active reservation on assertEditable but not on assertStageEditable', async () => {
        const { guard, release } = build();
        await guard.assertStageEditable(ctx, placed('ArrangingPayment'));
        expect(release).not.toHaveBeenCalled();
        await guard.assertEditable(ctx, placed('ArrangingPayment'));
        expect(release).toHaveBeenCalledTimes(1);
    });
});
