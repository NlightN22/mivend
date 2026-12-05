import { describe, expect, it } from 'vitest';

import { ReservationExpiryService } from '../../reservation-expiry.service';
import { ReservationSettings } from '../../reservation-settings';
import { localDate } from '../../term/reservation-term-dates';
import { mockCtx } from './reserve-order.harness';
import { dateIn, useReservationTerms } from './reservation-term.harness';

const { h, enqueued, terms, apply, requests, rows, seedOrder, reserved, approve } =
    useReservationTerms('reservation_term');

describe('manual reservation terms (real Postgres)', () => {
    it('a confirmation reserves nothing until approved, then reserves the typed days once', async () => {
        const orderId = await seedOrder();

        await expect(terms().requestConfirm(mockCtx, orderId, 9)).resolves.toEqual([]);
        // Only the soft hold stands while the term waits.
        expect((await rows(orderId)).map(r => r.status)).toEqual(['soft']);
        const [request] = await requests();
        expect(request).toMatchObject({ kind: 'confirm', requestedDays: 9, totalDays: 9 });
        expect(enqueued).toEqual([request!.id]);

        const results = await Promise.all([approve(request!.id), approve(request!.id)]);

        expect(results.filter(r => r.applied)).toHaveLength(1);
        const held = (await rows(orderId)).filter(r => r.status === 'active');
        expect(held).toHaveLength(1);
        expect(
            Math.round((held[0]!.expiresAt.getTime() - held[0]!.reservedAt.getTime()) / 86_400_000),
        ).toBe(9);
        expect((await requests())[0]!.applyOutcome).toBe('applied');
    });

    it('two filings at once leave one open request', async () => {
        const orderId = await reserved();

        const results = await Promise.allSettled([
            terms().requestExtension(mockCtx, orderId, dateIn(10), 'late delivery'),
            terms().requestExtension(mockCtx, orderId, dateIn(12), 'late delivery'),
        ]);

        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await requests()).toHaveLength(1);
    });

    it('refuses a past or not later date, a missing reason and an order with no active reserve', async () => {
        const orderId = await reserved(5);
        for (const date of [dateIn(-1), dateIn(0), dateIn(5), '2026-02-30']) {
            await expect(
                terms().requestExtension(mockCtx, orderId, date, 'x'),
            ).rejects.toMatchObject({ extensions: { code: 'RESERVATION_TERM_DATE_NOT_LATER' } });
        }
        await expect(terms().requestExtension(mockCtx, orderId, dateIn(8), ' ')).rejects.toThrow(
            'reason',
        );
        await h.service.releaseReservations(mockCtx, orderId);
        await expect(
            terms().requestExtension(mockCtx, orderId, dateIn(8), 'x'),
        ).rejects.toMatchObject({
            extensions: { code: 'RESERVATION_TERM_NO_ACTIVE_RESERVATION' },
        });
        expect(await requests()).toHaveLength(0);
    });

    it('counts the total from the first reserve, across a release and a new reserve', async () => {
        const orderId = await reserved(3);
        await h.dataSource.query(
            `UPDATE reservation_test_reservation SET "reservedAt" = "reservedAt" - interval '20 days'`,
        );
        await h.service.releaseReservations(mockCtx, orderId);
        await h.dataSource.query(
            `UPDATE reservation_test_order SET "customFieldsReservationstate" = NULL`,
        );
        await h.service.reserveOrder(mockCtx, orderId, 3, 'auto-prepaid');

        const request = await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');

        expect(request.requestedDays).toBe(7);
        expect(request.totalDays).toBe(30);
    });

    it('a result delivered twice at once lengthens once and clears the intervention flag', async () => {
        const orderId = await reserved();
        await h.dataSource.query(
            `UPDATE reservation_test_reservation SET "interventionFlaggedAt" = now()`,
        );
        const request = await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');

        const results = await Promise.all([
            approve(Number(request.id)),
            approve(Number(request.id)),
        ]);

        expect(results.filter(r => r.applied)).toHaveLength(1);
        const [row] = await rows(orderId);
        expect(localDate(row!.expiresAt)).toBe(dateIn(10));
        expect(row!.interventionFlaggedAt).toBeNull();
    });

    it('the expiry sweep racing the apply never leaves the new end flagged', async () => {
        const orderId = await reserved();
        await h.dataSource.query(
            `UPDATE reservation_test_reservation SET "expiresAt" = now() - interval '1 hour'`,
        );
        const request = await terms().requestExtension(mockCtx, orderId, dateIn(5), 'x');
        const sweep = new ReservationExpiryService(
            h.connection,
            { create: async () => mockCtx } as never,
            { send: async () => undefined } as never,
            {} as never,
            { releaseDue: async () => 0 } as never,
            { expireDueSoft: async () => 0 } as never,
            new ReservationSettings({}),
            { ordersWithManager: async () => new Set<string>() } as never,
        );

        await Promise.all([sweep.expireDueReservations(), approve(Number(request.id))]);

        const [row] = await rows(orderId);
        expect(row!.status).toBe('active');
        expect(localDate(row!.expiresAt)).toBe(dateIn(5));
        expect(row!.interventionFlaggedAt).toBeNull();
    });

    it('applies nothing when the reservation was released while the request waited', async () => {
        const orderId = await reserved();
        const request = await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');
        await h.service.releaseReservations(mockCtx, orderId);

        await approve(Number(request.id));

        expect((await rows(orderId)).every(r => r.status === 'released')).toBe(true);
        expect((await requests())[0]).toMatchObject({
            status: 'approved',
            applyOutcome: 'no-active-reservation',
        });
    });

    it('ignores a result for another version and resends a failed request as the next one', async () => {
        const orderId = await reserved();
        const request = await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');
        await apply().applyDecision(mockCtx, {
            requestId: Number(request.id),
            version: 1,
            outcome: 'failed',
            comment: 'timeout',
            failureCode: 'delivery',
        });

        await terms().resend(mockCtx, request.id);
        const stale = await approve(Number(request.id), 1);

        expect(stale.applied).toBe(false);
        expect((await requests())[0]).toMatchObject({ status: 'submitted', version: 2 });
        expect(enqueued).toHaveLength(2);
    });

    it('does not resend a request refused for the service cap', async () => {
        const orderId = await reserved();
        const request = await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');
        await apply().applyDecision(mockCtx, {
            requestId: Number(request.id),
            version: 1,
            outcome: 'failed',
            comment: 'cap',
            failureCode: 'total-above-cap',
        });

        await expect(terms().resend(mockCtx, request.id)).rejects.toMatchObject({
            extensions: { code: 'RESERVATION_TERM_NOT_RESENDABLE' },
        });
    });
});
