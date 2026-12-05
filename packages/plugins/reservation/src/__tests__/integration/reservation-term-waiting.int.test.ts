import { describe, expect, it } from 'vitest';

import { OrderCancellationService } from '../../order-cancellation.service';
import { ReservationExpiryService } from '../../reservation-expiry.service';
import { ReservationSettings } from '../../reservation-settings';
import { mockCtx } from './reserve-order.harness';
import { dateIn, useReservationTerms } from './reservation-term.harness';

const { h, terms, apply, requests, rows, seedOrder, reserved, approve } = useReservationTerms(
    'reservation_term_waiting',
);

const decide = (requestId: number, outcome: 'rejected' | 'failed') =>
    apply().applyDecision(mockCtx, { requestId, version: 1, outcome, comment: null });

const statuses = async (orderId: string): Promise<string[]> =>
    (await rows(orderId)).map(row => row.status).sort();

const endedDaysAgo = (days: number) =>
    h.dataSource.query(
        `UPDATE reservation_test_reservation SET "expiresAt" = now() - make_interval(days => $1)`,
        [days],
    );

async function sweptOrders(): Promise<string[]> {
    const swept: string[] = [];
    await new ReservationExpiryService(
        h.connection,
        { create: async () => mockCtx } as never,
        { send: async () => undefined } as never,
        {
            cancel: async (_ctx: unknown, orderId: string) => {
                swept.push(orderId);
                return { kind: 'reserve-not-due' };
            },
        } as never,
        { releaseDue: async () => 0 } as never,
        { expireDueSoft: async () => 0 } as never,
        new ReservationSettings({}),
        { ordersWithManager: async () => new Set<string>() } as never,
    ).expireDueReservations();
    return swept;
}

describe('an order while its reservation term waits for a decision (real Postgres)', () => {
    it('holds the stock softly while a confirmation waits and drops the hold on a refusal', async () => {
        const orderId = await seedOrder();

        await terms().requestConfirm(mockCtx, orderId, 9);
        expect(await statuses(orderId)).toEqual(['soft']);

        await decide(Number((await requests())[0]!.id), 'rejected');
        expect(await statuses(orderId)).toEqual(['released']);
    });

    it('replaces the soft hold with the real reserve on approval and takes it again on a resend', async () => {
        const orderId = await seedOrder();
        await terms().requestConfirm(mockCtx, orderId, 9);
        const id = Number((await requests())[0]!.id);
        await decide(id, 'failed');

        await terms().resend(mockCtx, id);
        expect(await statuses(orderId)).toEqual(['released', 'soft']);
        await approve(id, 2);

        expect(await statuses(orderId)).toEqual(['active', 'released', 'released']);
    });

    it('does not expire a non-prepaid reserve for three days while an extension waits', async () => {
        const orderId = await reserved();
        await h.dataSource.query(
            `UPDATE reservation_test_reservation SET "creationMethod" = 'manual'`,
        );
        await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');

        await endedDaysAgo(2);
        expect(await sweptOrders()).toEqual([]);
        await endedDaysAgo(4);
        expect(await sweptOrders()).toEqual([orderId]);
    });

    it('expires at once when the extension is refused', async () => {
        const orderId = await reserved();
        await h.dataSource.query(
            `UPDATE reservation_test_reservation SET "creationMethod" = 'manual'`,
        );
        await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');
        await endedDaysAgo(1);

        await decide(Number((await requests())[0]!.id), 'rejected');

        expect(await sweptOrders()).toEqual([orderId]);
    });

    it('rechecks the wait under the cancel locks, so a request filed after the sweep read still holds', async () => {
        const orderId = await reserved();
        await h.dataSource.query(
            `UPDATE reservation_test_reservation SET "creationMethod" = 'manual'`,
        );
        await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');
        await endedDaysAgo(1);
        const cancellation = new OrderCancellationService(
            h.connection,
            ...([{}, {}, {}, {}, {}, {}, {}] as never as [
                never,
                never,
                never,
                never,
                never,
                never,
                never,
            ]),
        );

        const outcome = await cancellation.cancel(mockCtx, orderId, 'reserve-expired', {
            requestRegistered: false,
            reserveDueBy: new Date(),
            extensionHeldAfter: new Date(Date.now() - 3 * 86_400_000),
        });

        expect(outcome.kind).toBe('reserve-not-due');
    });
});
