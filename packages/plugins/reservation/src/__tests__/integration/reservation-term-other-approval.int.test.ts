import { describe, expect, it } from 'vitest';

import { ApprovalPendingError, OrderNotEligibleError } from '../../reservation-errors';
import { ReservationTermReleaseService } from '../../term/reservation-term-release.service';
import { mockCtx, TestOrder } from './reserve-order.harness';
import { useReservationTerms } from './reservation-term.harness';

const { h, terms, apply, requests, rows, seedOrder, reserved, approve } = useReservationTerms(
    'reservation_term_other_approval',
);

const setApproval = async (orderId: string, approvalState: string): Promise<void> => {
    await h.dataSource.getRepository(TestOrder).update(orderId, {
        customFields: { approvalState },
    });
};

const active = async (orderId: string): Promise<Array<{ days: number; by: string | null }>> =>
    (await rows(orderId))
        .filter(r => r.status === 'active')
        .map(r => ({
            days: Math.round((r.expiresAt.getTime() - r.reservedAt.getTime()) / 86_400_000),
            by: r.confirmedByAdministratorId,
        }));

// A confirmation term filed first, approved while the order then waits for another approval.
async function approvedWhileWaiting(): Promise<string> {
    const orderId = await seedOrder();
    await terms().requestConfirm(mockCtx, orderId, 9);
    await setApproval(orderId, 'AWAITING_APPROVAL');
    await approve((await requests())[0]!.id);
    return orderId;
}

describe('an approved confirmation term while another approval is open (real Postgres)', () => {
    it('waits, reserves nothing, and the release reserves its days exactly once', async () => {
        const orderId = await approvedWhileWaiting();

        expect((await requests())[0]).toMatchObject({
            status: 'approved',
            applyOutcome: 'awaiting-other-approval',
        });
        expect(await active(orderId)).toEqual([]);

        await setApproval(orderId, 'APPROVED');
        const results = await Promise.all([
            apply().applyWaiting(mockCtx, orderId),
            apply().applyWaiting(mockCtx, orderId),
        ]);

        expect(results.sort()).toEqual([false, true]);
        expect(await active(orderId)).toEqual([{ days: 9, by: 'user-1' }]);
        expect((await requests())[0]!.applyOutcome).toBe('applied');
    });

    it('lengthens a reserve another trigger made first', async () => {
        const orderId = await approvedWhileWaiting();
        await setApproval(orderId, 'APPROVED');
        await h.service.reserveOrder(mockCtx, orderId, 3, 'auto-prepaid');

        expect(await apply().applyWaiting(mockCtx, orderId)).toBe(true);

        expect(await active(orderId)).toEqual([{ days: 9, by: 'user-1' }]);
    });

    it('keeps waiting when the release is refused, and applies at the next one', async () => {
        const orderId = await approvedWhileWaiting();
        await setApproval(orderId, 'APPROVED');
        const orders = h.dataSource.getRepository(TestOrder);
        await orders.update(orderId, { customFields: { isExternal: true } });

        await expect(apply().applyWaiting(mockCtx, orderId)).rejects.toThrow(OrderNotEligibleError);
        expect((await requests())[0]!.applyOutcome).toBe('awaiting-other-approval');

        await orders.update(orderId, { customFields: { isExternal: false } });
        expect(await apply().applyWaiting(mockCtx, orderId)).toBe(true);
        expect(await active(orderId)).toEqual([{ days: 9, by: 'user-1' }]);
    });

    it('is withdrawn by a manual release', async () => {
        const orderId = await approvedWhileWaiting();

        await new ReservationTermReleaseService(h.connection, h.service, {
            withdraw: async () => undefined,
        } as never).release(mockCtx, orderId);
        await setApproval(orderId, 'APPROVED');

        expect(await apply().applyWaiting(mockCtx, orderId)).toBe(false);
        expect((await requests())[0]!.applyOutcome).toBe('withdrawn-by-release');
    });
});

describe('reserveOrder on an order waiting for an approval', () => {
    it.each(['manual', 'auto-prepaid'] as const)(
        'returns the existing reserve to a %s repeat without confirming it',
        async trigger => {
            const orderId = await reserved(3);
            await setApproval(orderId, 'AWAITING_APPROVAL');

            const result = await h.service.reserveOrder(mockCtx, orderId, 5, trigger, 'admin-1');

            expect(result).toHaveLength(1);
            expect(await active(orderId)).toEqual([{ days: 3, by: null }]);
        },
    );

    it('still refuses an order with no reserve', async () => {
        const orderId = await seedOrder();
        await setApproval(orderId, 'NEEDS_MANAGER_DECISION');

        await expect(h.service.reserveOrder(mockCtx, orderId, 3, 'manual')).rejects.toThrow(
            ApprovalPendingError,
        );
    });
});
