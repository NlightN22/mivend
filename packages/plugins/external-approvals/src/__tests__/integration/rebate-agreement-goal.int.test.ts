import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PARTNER, TEMPLATE, TRUNCATE, ctx, startRebateHarness } from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the goal is a link plus a copied target, never both, and filing is what fixes the copy.
let h: RebateHarness;
const COMMITMENT = '55555555-5555-4555-8555-555555555555';

const save = (patch: Record<string, unknown> = {}): Promise<string> =>
    h.agreements.saveDraft(
        ctx,
        {
            partnerUuid: PARTNER,
            templateUuid: TEMPLATE,
            currency: 'RUB',
            periodFrom: '2027-01-01',
            periodTo: '2027-12-31',
            settlementInterval: 'quarter',
            metric: 'turnover',
            scale: [{ threshold: 100_000, ratePercent: 4 }],
            limitAmount: null,
            goalPartnerCommitmentUuid: null,
            goalAmount: null,
            ...patch,
        },
        7,
    );
const row = async (uuid: string): Promise<Record<string, unknown>> =>
    (
        await h.dataSource.query(
            `SELECT status, "goalAmount", "goalSnapshotAmount", "goalPartnerCommitmentUuid" FROM rebate_agreement WHERE uuid = $1`,
            [uuid],
        )
    )[0];
const target = (value: string): Promise<unknown> =>
    h.dataSource.query(`UPDATE partner_commitment SET target = $1`, [value]);

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_agreement_goal');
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
    await h.dataSource.query(`INSERT INTO partner_counterparty ("partnerId") VALUES (1)`);
    await h.dataSource.query(
        `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
         VALUES ($1, 'rebate-turnover', 1, 'Turnover rebate', $2, 'published')`,
        [TEMPLATE, JSON.stringify({ metrics: ['turnover'], intervals: ['quarter'] })],
    );
    await h.dataSource.query(
        `INSERT INTO partner_commitment (uuid, number, "partnerId", kind, currency, target, status, "validFrom", "validTo")
         VALUES ($1, '900', 1, 'amount', 'RUB', 12500.50, 'effective', '2027-01-01', '2027-12-31')`,
        [COMMITMENT],
    );
});

describe('the goal of a rebate agreement', () => {
    it('refuses a typed figure next to a partner commitment on save', async () => {
        await expect(
            save({ goalPartnerCommitmentUuid: COMMITMENT, goalAmount: 5 }),
        ).rejects.toMatchObject({ code: 'INVALID', issues: ['GOAL_AMBIGUOUS'] });
    });

    it('refuses both on filing, even when the row was written around the save', async () => {
        const uuid = await save({ goalAmount: 900_000 });
        await h.dataSource.query(
            `UPDATE rebate_agreement SET "goalPartnerCommitmentUuid" = $1 WHERE uuid = $2`,
            [COMMITMENT, uuid],
        );
        await expect(h.approvals.submit(ctx, uuid)).rejects.toMatchObject({
            code: 'INVALID',
            issues: ['GOAL_AMBIGUOUS'],
        });
    });

    it.each([
        [
            'another partner',
            `UPDATE partner_commitment SET "partnerId" = 2`,
            'GOAL_COMMITMENT_NOT_FOUND',
        ],
        [
            'a draft',
            `UPDATE partner_commitment SET status = 'draft'`,
            'GOAL_COMMITMENT_NOT_EFFECTIVE',
        ],
        [
            'a volume',
            `UPDATE partner_commitment SET kind = 'volume'`,
            'GOAL_COMMITMENT_UNCOMPARABLE',
        ],
        [
            'another currency',
            `UPDATE partner_commitment SET currency = 'EUR'`,
            'GOAL_COMMITMENT_UNCOMPARABLE',
        ],
        [
            'another period',
            `UPDATE partner_commitment SET "validTo" = '2027-06-30'`,
            'GOAL_COMMITMENT_PERIOD',
        ],
    ])('refuses %s as a goal', async (_name, sql, issue) => {
        await h.dataSource.query(sql);
        await expect(save({ goalPartnerCommitmentUuid: COMMITMENT })).rejects.toMatchObject({
            issues: [issue],
        });
    });

    it('copies the target at filing and keeps it when the commitment changes later', async () => {
        const uuid = await save({ goalPartnerCommitmentUuid: COMMITMENT });
        expect(await row(uuid)).toMatchObject({ goalAmount: null, goalSnapshotAmount: '1250050' });
        await target('20000');
        await h.approvals.submit(ctx, uuid);
        expect(await row(uuid)).toMatchObject({
            status: 'approval',
            goalSnapshotAmount: '2000000',
        });
        await target('30000');
        expect(await row(uuid)).toMatchObject({ goalSnapshotAmount: '2000000' });
        const [request] = await h.dataSource.query(
            `SELECT "requestBody" FROM external_rebate_agreement_approval_request`,
        );
        expect(request.requestBody.rebateAgreement).toMatchObject({
            goalAmount: null,
            goalCommitmentId: COMMITMENT,
            goalCommitmentTarget: { value: 2_000_000, currency: 'RUB' },
        });
    });

    it('takes a changed commitment only through a new version of the draft', async () => {
        const uuid = await save({ goalPartnerCommitmentUuid: COMMITMENT });
        await h.approvals.submit(ctx, uuid);
        await target('30000');
        await expect(save({ uuid, goalPartnerCommitmentUuid: COMMITMENT })).rejects.toMatchObject({
            code: 'NOT_EDITABLE',
        });
    });

    it('a figure typed instead sends the figure and no commitment', async () => {
        const uuid = await save({ goalAmount: 900_000 });
        await h.approvals.submit(ctx, uuid);
        const [request] = await h.dataSource.query(
            `SELECT "requestBody" FROM external_rebate_agreement_approval_request`,
        );
        expect(request.requestBody.rebateAgreement).toMatchObject({
            goalAmount: 900_000,
            goalCommitmentId: null,
        });
        expect(request.requestBody.rebateAgreement.goalCommitmentTarget).toBeUndefined();
    });
});
