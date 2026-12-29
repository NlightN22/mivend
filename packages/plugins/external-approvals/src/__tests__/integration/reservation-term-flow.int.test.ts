import { describe, expect, it } from 'vitest';
import { testRequestContext as ctx } from 'shared';
import { APPROVAL_ID } from '../fixtures/approval-event';
import {
    answer,
    hooks,
    expiresAt,
    outbox,
    requests,
    result,
    results,
    sender,
    target,
    term,
    termId,
    termUuid,
    urls,
    useReservationTermHarness,
} from '../fixtures/reservation-term-harness';

useReservationTermHarness('external_reservation_term_flow');

describe('reservation term approval flow (real Postgres)', () => {
    it('keeps one outbox row per version with the request facts', async () => {
        await requests.enqueue(ctx, termId);

        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            requestBody: {
                approvalType: 'reservation.extension',
                documentId: termUuid,
                documentNumber: '1001-01',
                participants: { manager: { system: 'erp', id: 'mgr-1' } },
                counterparty: { id: 'cp-1', name: 'Customer 1' },
                reservationExtension: { requestedDays: 9, totalDays: 10, prepaid: false },
            },
        });
    });

    it('applies an automatic approval from its event, exactly once under double delivery', async () => {
        answer.body = { approvalId: APPROVAL_ID, state: 'approved', auto: true };
        await sender.processDue();
        expect((await term()).status).toBe('submitted');
        expect((await outbox())[0]).toMatchObject({ status: 'accepted' });
        const message = result('approved');

        const outcomes = await Promise.all([
            results.tryHandle(ctx, message),
            results.tryHandle(ctx, message),
        ]);

        expect(outcomes.sort()).toEqual(['applied', 'duplicate']);
        expect((await term()).applyOutcome).toBe('applied');
        expect(await expiresAt()).toBe(target.getTime());
    });

    it('applies a result that arrives before the create answer is recorded', async () => {
        hooks.beforeAnswer = async () => {
            const [row] = await outbox();
            await results.tryHandle(ctx, result('approved', { key: row!.idempotencyKey }));
        };

        await sender.processDue();

        expect((await term()).status).toBe('approved');
        expect((await outbox())[0]).toMatchObject({ status: 'completed', outcome: 'approved' });
        expect(await expiresAt()).toBe(target.getTime());
    });

    it('changes nothing on a rejection and ignores another version', async () => {
        await sender.processDue();
        const before = await expiresAt();

        expect(await results.tryHandle(ctx, result('approved', { entityVersion: 2 }))).toBe(
            'stale',
        );
        expect(await results.tryHandle(ctx, result('rejected'))).toBe('applied');

        expect((await term()).status).toBe('rejected');
        expect(await expiresAt()).toBe(before);
    });

    it('fails the document with the cap text when the service refuses the total', async () => {
        answer.status = 400;
        answer.body = {
            detail: 'total must not exceed 7 days',
            violations: [{ id: 'reservation.total-above-cap' }],
        };

        await sender.processDue();

        expect(await term()).toMatchObject({
            status: 'failed',
            failureCode: 'total-above-cap',
            statusReason: 'total must not exceed 7 days',
        });
    });

    it('keeps the request queued while the service is unreachable', async () => {
        answer.status = 503;
        answer.body = null;

        await sender.processDue();

        expect((await term()).status).toBe('submitted');
        expect((await outbox())[0]).toMatchObject({ status: 'queued', retryCount: 1 });
    });

    it('links the card of the current version once the service has answered with an id', async () => {
        expect(await urls.approvalUrl(ctx, await term())).toBeNull();

        await sender.processDue();

        expect(await urls.approvalUrl(ctx, await term())).toBe(
            `https://approvals.example.com/approvals/${APPROVAL_ID}`,
        );
    });
});
