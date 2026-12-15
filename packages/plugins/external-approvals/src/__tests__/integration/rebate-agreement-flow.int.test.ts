import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PARTNER, TEMPLATE, ctx } from './rebate-agreement-harness';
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

// Real Postgres: the agreement lock and the unique (agreement, version) outbox row decide who wins when submits race.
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
