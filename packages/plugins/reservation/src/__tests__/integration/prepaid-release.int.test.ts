import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { testOrderStatusDictionary } from '@mivend/plugin-erp-order';

import { PrepaidReleaseService } from '../../reminders/prepaid-release.service';
import { ReservationReminderLedger } from '../../reminders/reservation-reminder.ledger';
import { ReservationSettings } from '../../reservation-settings';
import { ReservationTermReleaseService } from '../../term/reservation-term-release.service';
import { mockCtx, TestOrder } from './reserve-order.harness';
import { dateIn, useReservationTerms } from './reservation-term.harness';

// Real Postgres: the prepaid safety valve against extensions and a second sweep.
const { h, terms, requests, rows, reserved, approve } = useReservationTerms('prepaid_release');
let sent: Array<Record<string, string>>;
let withdrawn: number[];

beforeAll(async () => {
    await h.dataSource.query(
        `CREATE TABLE reservation_reminder (id serial primary key, uuid uuid, "reservationId" varchar,
            "orderCode" varchar, kind varchar, "endsAt" timestamp, "recipientAdministratorId" varchar, "digestDay" date,
            UNIQUE ("reservationId", kind, "endsAt", "recipientAdministratorId"))`,
    );
});

beforeEach(async () => {
    sent = [];
    withdrawn = [];
    await h.dataSource.query('TRUNCATE reservation_reminder');
});

const valve = (): PrepaidReleaseService =>
    new PrepaidReleaseService(
        h.connection,
        { dictionary: async () => testOrderStatusDictionary() } as never,
        new ReservationTermReleaseService(h.connection, h.service, {
            withdraw: async (_c: unknown, id: number) => {
                withdrawn.push(id);
            },
        } as never),
        { managerOf: async () => 'manager-1' } as never,
        new ReservationReminderLedger(h.connection),
        {
            send: async (_c: unknown, input: Record<string, string>) => {
                sent.push(input);
            },
        } as never,
        new ReservationSettings({}),
    );

const endedDaysAgo = (days: number): Promise<unknown> =>
    h.dataSource.query(`UPDATE reservation_test_reservation SET "expiresAt" = $1`, [
        new Date(Date.now() - days * 86_400_000),
    ]);

const ledger = (): Promise<unknown[]> => h.dataSource.query('SELECT * FROM reservation_reminder');

describe('prepaid safety valve', () => {
    it('keeps the reserve before 14 days, then releases only the reserve and tells manager and customer', async () => {
        const orderId = await reserved();
        await endedDaysAgo(13);
        expect(await valve().releaseDue(mockCtx)).toBe(0);

        await endedDaysAgo(15);
        expect(await valve().releaseDue(mockCtx)).toBe(1);

        expect((await rows(orderId)).map(r => r.status)).toEqual(['released']);
        const order = await h.dataSource.getRepository(TestOrder).findOneByOrFail({ id: orderId });
        expect(order.state).toBe('PaymentAuthorized');
        expect(await ledger()).toEqual([
            expect.objectContaining({
                kind: 'prepaid-released',
                recipientAdministratorId: 'manager-1',
            }),
        ]);
        expect(sent).toEqual([
            expect.objectContaining({
                recipientType: 'customer',
                sourceType: 'reservation-released',
            }),
        ]);
    });

    it('releases once when two sweeps run at once', async () => {
        await reserved();
        await endedDaysAgo(15);

        const results = await Promise.all([
            valve().releaseDue(mockCtx),
            valve().releaseDue(mockCtx),
        ]);

        expect(results[0]! + results[1]!).toBe(1);
        expect(sent).toHaveLength(1);
        expect(await ledger()).toHaveLength(1);
    });

    it('withdraws an open term request, whose late approval changes nothing', async () => {
        const orderId = await reserved();
        const request = await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');
        await endedDaysAgo(15);

        await valve().releaseDue(mockCtx);
        await approve(Number(request.id));

        expect((await requests())[0]!.status).toBe('cancelled');
        expect(withdrawn).toEqual([Number(request.id)]);
        expect((await rows(orderId))[0]!.status).toBe('released');
    });

    it('racing an approval ends either lengthened or released, never both', async () => {
        const orderId = await reserved();
        await endedDaysAgo(15);
        const request = await terms().requestExtension(mockCtx, orderId, dateIn(10), 'x');

        await Promise.all([valve().releaseDue(mockCtx), approve(Number(request.id))]);

        const [row] = await rows(orderId);
        const [term] = await requests();
        if (row!.status === 'active') {
            expect(term!.applyOutcome).toBe('applied');
            expect(sent).toEqual([]);
        } else {
            expect(term!.status).toBe('cancelled');
            expect(row!.status).toBe('released');
        }
    });

    it('leaves an order the ERP holds', async () => {
        const orderId = await reserved();
        await h.dataSource.query(
            `UPDATE reservation_test_order SET "customFieldsErporderid" = 'erp-1' WHERE id = $1`,
            [orderId],
        );
        await endedDaysAgo(30);

        expect(await valve().releaseDue(mockCtx)).toBe(0);
        expect((await rows(orderId))[0]!.status).toBe('active');
        expect(sent).toEqual([]);
    });
});
