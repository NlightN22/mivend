import { describe, expect, it } from 'vitest';
import { Reservation, ReservationTermReleaseService } from '@mivend/plugin-reservation';
import { testRequestContext as ctx } from 'shared';
import { APPROVAL_ID } from '../fixtures/approval-event';
import {
    cancelCalls,
    cancels,
    connection,
    dataSource,
    expiresAt,
    outbox,
    port,
    result,
    results,
    sender,
    term,
    useReservationTermHarness,
} from '../fixtures/reservation-term-harness';

useReservationTermHarness('external_reservation_term_withdraw');

describe('reservation term withdrawal (real Postgres)', () => {
    it('a cancelled order ends a request that never left, with no call', async () => {
        expect(await cancels.cancelForOrder(ctx, (await term()).orderId)).toBe(true);

        await sender.processDue();
        await cancels.processDue();

        expect((await term()).status).toBe('cancelled');
        expect((await outbox())[0]).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        expect(cancelCalls).toEqual([]);
    });

    it('withdraws an accepted request once, also when the order cancel was missed', async () => {
        await sender.processDue();
        const before = await expiresAt();
        await dataSource.query(`UPDATE "order" SET state = 'Cancelled'`);

        await Promise.all([cancels.processDue(), cancels.processDue()]);
        await cancels.processDue();

        expect(cancelCalls).toEqual([APPROVAL_ID]);
        expect((await term()).status).toBe('cancelled');
        const [row] = await outbox();
        expect(row).toMatchObject({ status: 'completed', outcome: 'cancelled' });
        const own = result('approved', {
            causationId: row!.cancelKey,
            eventType: 'approval.cancelled',
            payload: { outcome: 'cancelled' },
        });
        expect(await results.tryHandle(ctx, own)).toBe('applied');
        expect(await expiresAt()).toBe(before);
    });

    it('a late approval of a withdrawn request changes nothing', async () => {
        await sender.processDue();
        const before = await expiresAt();
        await cancels.cancelForOrder(ctx, (await term()).orderId);

        await results.tryHandle(ctx, result('approved'));

        expect((await term()).status).toBe('cancelled');
        expect(await expiresAt()).toBe(before);
    });
    it('a staff release withdraws the waiting request and a late approval reserves nothing', async () => {
        await sender.processDue();
        const release = new ReservationTermReleaseService(
            connection,
            {
                releaseReservations: async () => {
                    await dataSource.query(`UPDATE reservation SET status = 'released'`);
                    return 1;
                },
            } as never,
            port,
        );

        await release.release(ctx, (await term()).orderId);
        await results.tryHandle(ctx, result('approved'));
        await cancels.processDue();

        expect((await term()).status).toBe('cancelled');
        expect(cancelCalls).toEqual([APPROVAL_ID]);
        expect(await dataSource.getRepository(Reservation).countBy({ status: 'active' })).toBe(0);
    });
});
