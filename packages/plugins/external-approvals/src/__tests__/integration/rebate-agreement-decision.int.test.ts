import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { APPROVAL_ID } from '../fixtures/approval-event';
import { PARTNER, TEMPLATE, ctx, resultFor } from './rebate-agreement-harness';
import {
    agreement,
    h,
    outbox,
    resetFlow,
    startFlow,
    stopFlow,
    submitted,
    uuid,
} from './rebate-agreement-flow-fixture';

beforeAll(startFlow);
afterAll(stopFlow);
beforeEach(resetFlow);

// Real Postgres: results of the approvals service race the agreement lock; the agreement is decided once.
describe('the decision of the approvals service', () => {
    it('approved makes the agreement active with its edition untouched, once', async () => {
        await submitted();
        const message = resultFor(uuid, 'approved');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await agreement()).toEqual({
            status: 'active',
            version: 1,
            approvalRequestId: APPROVAL_ID,
        });
        expect((await outbox())[0]).toMatchObject({ status: 'completed', outcome: 'approved' });
    });

    it.each(['rejected', 'returned', 'cancelled'] as const)(
        '%s returns the agreement to a draft as the next version with the comment kept',
        async outcome => {
            await submitted();
            expect(await h.results.tryHandle(ctx, resultFor(uuid, outcome))).toBe('applied');
            expect(await agreement()).toMatchObject({ status: 'draft', version: 2 });
            expect((await outbox())[0]).toMatchObject({
                outcome,
                decisionComment: 'Rate is too high',
            });
            await h.approvals.submit(ctx, uuid);
            expect((await outbox()).map(r => r.requestBody.documentVersion)).toEqual([1, 2]);
        },
    );

    it('a result racing a submit of the same agreement and another one of the partner never deadlocks', async () => {
        await submitted();
        const other = await h.agreements.saveDraft(
            ctx,
            {
                partnerUuid: PARTNER,
                templateUuid: TEMPLATE,
                currency: 'RUB',
                periodFrom: '2028-01-01',
                periodTo: '2028-12-31',
                settlementInterval: 'quarter',
                metric: 'turnover',
                scale: [{ threshold: 100_000, ratePercent: 2 }],
                limitAmount: null,
                goalPartnerCommitmentUuid: null,
                goalAmount: null,
            },
            7,
        );
        const settled = await Promise.allSettled([
            h.approvals.submit(ctx, uuid),
            h.approvals.submit(ctx, other),
            h.results.tryHandle(ctx, resultFor(uuid, 'approved')),
            h.results.tryHandle(ctx, resultFor(uuid, 'approved')),
        ]);
        const text = settled.map(r => (r.status === 'rejected' ? String(r.reason) : '')).join(' ');
        expect(text).not.toMatch(/deadlock/i);
        expect((await agreement()).status).toBe('active');
    });

    it('stores a result for another version as stale and changes nothing', async () => {
        await submitted();
        expect(
            await h.results.tryHandle(ctx, resultFor(uuid, 'approved', { entityVersion: 3 })),
        ).toBe('stale');
        expect((await agreement()).status).toBe('approval');
    });

    it('ignores the result of an approval that is not a rebate one', async () => {
        await submitted();
        expect(
            await h.results.tryHandle(
                ctx,
                resultFor(PARTNER, 'approved', {
                    causationId: PARTNER,
                    payload: { approvalId: PARTNER },
                }),
            ),
        ).toBeNull();
        expect((await agreement()).status).toBe('approval');
    });

    it('a late result for a draft that was already returned changes nothing', async () => {
        await submitted();
        await h.results.tryHandle(ctx, resultFor(uuid, 'rejected'));
        const late = resultFor(uuid, 'approved');
        expect(await h.results.tryHandle(ctx, late)).toBe('rejected');
        expect(await agreement()).toMatchObject({ status: 'draft', version: 2 });
    });

    it('one of two parallel results wins and the agreement is decided once', async () => {
        await submitted();
        const settled = await Promise.all([
            h.results.tryHandle(ctx, resultFor(uuid, 'approved')),
            h.results.tryHandle(ctx, resultFor(uuid, 'rejected')),
        ]);
        expect(settled.filter(r => r === 'applied')).toHaveLength(1);
        expect(['active', 'draft']).toContain((await agreement()).status);
    });

    it('the sender posts the queued body and moves the row to accepted', async () => {
        await h.approvals.submit(ctx, uuid);
        h.answer.status = 201;
        h.answer.body = { approvalId: APPROVAL_ID, state: 'in-progress' };
        expect(await h.sender.processDue()).toEqual({ claimed: 1 });
        expect((await outbox())[0].status).toBe('accepted');
        expect((await agreement()).status).toBe('approval');
    });

    it('a body the service refuses returns the agreement to a draft as the next version', async () => {
        await h.approvals.submit(ctx, uuid);
        h.answer.status = 400;
        h.answer.body = { detail: 'bad body' };
        await h.sender.processDue();
        expect((await outbox())[0]).toMatchObject({ status: 'failed' });
        expect(await agreement()).toMatchObject({ status: 'draft', version: 2 });
    });
});
