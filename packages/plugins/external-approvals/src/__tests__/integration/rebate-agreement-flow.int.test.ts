import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import {
    PARTNER,
    TEMPLATE,
    TRUNCATE,
    ctx,
    resultFor,
    startRebateHarness,
} from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the agreement lock and the unique (agreement, version) outbox row decide who wins when submits or results race.
let h: RebateHarness;
let uuid: string;

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_agreement_flow');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    h.actor.erpId = 'staff-1';
    await h.dataSource.query(`INSERT INTO partner (uuid, name) VALUES ($1, 'Partner 1')`, [
        PARTNER,
    ]);
    await h.dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId", "validTo") VALUES (1, NULL), (1, NULL), (1, '2020-01-01')`,
    );
    await h.dataSource.query(
        `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
         VALUES ($1, 'rebate-turnover', 1, 'Turnover rebate', $2, 'published')`,
        [TEMPLATE, JSON.stringify({ metrics: ['turnover'], intervals: ['quarter', 'year'] })],
    );
    uuid = await h.agreements.saveDraft(
        ctx,
        {
            partnerUuid: PARTNER,
            templateUuid: TEMPLATE,
            currency: 'RUB',
            periodFrom: '2027-01-01',
            periodTo: '2027-12-31',
            settlementInterval: 'quarter',
            metric: 'turnover',
            scale: [
                { threshold: 100_000, ratePercent: 2 },
                { threshold: 500_000, ratePercent: 4 },
            ],
            limitAmount: null,
            goalPartnerCommitmentUuid: null,
            goalAmount: 1_000_000,
        },
        7,
    );
});

const agreement = async (): Promise<{
    status: string;
    version: number;
    approvalRequestId: string | null;
}> =>
    (
        await h.dataSource.query(
            `SELECT status, version, "approvalRequestId" FROM rebate_agreement WHERE uuid = $1`,
            [uuid],
        )
    )[0];
const outbox = (): Promise<
    Array<{
        status: string;
        outcome: string | null;
        decisionComment: string | null;
        requestBody: Record<string, unknown>;
    }>
> =>
    h.dataSource.query(
        `SELECT status, outcome, "decisionComment", "requestBody" FROM external_rebate_agreement_approval_request ORDER BY id`,
    );
async function submitted(): Promise<void> {
    await h.approvals.submit(ctx, uuid);
    await h.dataSource.query(
        `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
}

describe('submitting a rebate agreement', () => {
    it('moves the draft to approval and writes one outbox row with the facts', async () => {
        await h.approvals.submit(ctx, uuid);
        expect(await agreement()).toMatchObject({ status: 'approval', version: 1 });
        const [row, ...rest] = await outbox();
        expect(rest).toEqual([]);
        expect(row.status).toBe('queued');
        expect(row.requestBody).toMatchObject({
            approvalType: 'rebate.agreement',
            documentId: uuid,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            rebateAgreement: {
                partner: { id: PARTNER, name: 'Partner 1' },
                template: { name: 'Ретробонус за оборот' },
                scopeSize: 2,
                recipient: { id: 'cp-1', name: 'Office' },
                facts: { maxRatePercent: 4, concessionEstimate: 40_000, periodDays: 365 },
                approverFacts: {
                    belowFloorAllowed: false,
                    plannedEffect: 40_000,
                    hasCommitments: false,
                },
            },
        });
    });

    it('sends the below-floor flag and an effective partner commitment as approver facts', async () => {
        await h.dataSource.query(`UPDATE rebate_agreement SET "belowFloorAllowed" = true`);
        await h.dataSource.query(
            `INSERT INTO partner_commitment ("partnerId", status, "validTo") SELECT id, 'effective', CURRENT_DATE + 30 FROM partner`,
        );
        await h.approvals.submit(ctx, uuid);
        const [row] = await outbox();
        expect(row.requestBody).toMatchObject({
            rebateAgreement: {
                approverFacts: { belowFloorAllowed: true, hasCommitments: true },
            },
        });
    });

    it('a second submit and two parallel submits leave one row', async () => {
        await h.approvals.submit(ctx, uuid);
        await expect(h.approvals.submit(ctx, uuid)).rejects.toMatchObject({
            code: 'BAD_TRANSITION',
        });
        await h.dataSource.query(`TRUNCATE external_rebate_agreement_approval_request`);
        await h.dataSource.query(`UPDATE rebate_agreement SET status = 'draft'`);
        const settled = await Promise.allSettled([
            h.approvals.submit(ctx, uuid),
            h.approvals.submit(ctx, uuid),
        ]);
        expect(settled.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await outbox()).toHaveLength(1);
        expect((await agreement()).status).toBe('approval');
    });

    it('refuses a changed draft that no longer validates, an actor without an ERP id and a missing agreement', async () => {
        await h.dataSource.query(`UPDATE rebate_agreement SET metric = 'margin'`);
        await expect(h.approvals.submit(ctx, uuid)).rejects.toMatchObject({ code: 'INVALID' });
        await h.dataSource.query(`UPDATE rebate_agreement SET metric = 'turnover'`);
        h.actor.erpId = null;
        await expect(h.approvals.submit(ctx, uuid)).rejects.toMatchObject({ code: 'NO_ERP_ID' });
        h.actor.erpId = 'staff-1';
        await expect(h.approvals.submit(ctx, PARTNER)).rejects.toMatchObject({ code: 'NOT_FOUND' });
        expect((await agreement()).status).toBe('draft');
        expect(await outbox()).toEqual([]);
    });

    it('rolls the status back when the outbox row cannot be written', async () => {
        await h.dataSource.query(
            `ALTER TABLE external_rebate_agreement_approval_request RENAME TO parked`,
        );
        await expect(h.approvals.submit(ctx, uuid)).rejects.toThrow();
        await h.dataSource.query(
            `ALTER TABLE parked RENAME TO external_rebate_agreement_approval_request`,
        );
        expect((await agreement()).status).toBe('draft');
    });
});

describe('overlapping agreements of one partner and metric', () => {
    async function second(patch: Record<string, unknown> = {}): Promise<string> {
        return h.agreements.saveDraft(
            ctx,
            {
                partnerUuid: PARTNER,
                templateUuid: TEMPLATE,
                currency: 'RUB',
                periodFrom: '2027-06-01',
                periodTo: '2028-05-31',
                settlementInterval: 'quarter',
                metric: 'turnover',
                scale: [{ threshold: 100_000, ratePercent: 2 }],
                limitAmount: null,
                goalPartnerCommitmentUuid: null,
                goalAmount: null,
                ...patch,
            },
            7,
        );
    }
    const refused = (work: Promise<void>): Promise<string> =>
        work.then(
            () => 'ok',
            (e: { code?: string }) => e.code ?? 'other',
        );

    it('refuses to file a draft that overlaps one in approval or active', async () => {
        await submitted();
        const other = await second();
        expect(await refused(h.approvals.submit(ctx, other))).toBe('OVERLAP');
        const later = await second({ periodFrom: '2028-01-01', periodTo: '2028-12-31' });
        expect(await refused(h.approvals.submit(ctx, later))).toBe('ok');
    });

    it('lets only one of two parallel filings through', async () => {
        const other = await second();
        const results = await Promise.all([
            refused(h.approvals.submit(ctx, uuid)),
            refused(h.approvals.submit(ctx, other)),
        ]);
        expect(results.filter(r => r === 'ok')).toHaveLength(1);
        expect(results).toContain('OVERLAP');
    });
});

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
