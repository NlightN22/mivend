import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import { PARTNER, TRUNCATE, ctx, startRebateHarness } from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the growth terms are read from the agreement row and the base figure from the settlement row.
const GROWTH_TEMPLATE = '99999999-9999-4999-8999-999999999999';
const SETTLEMENT = '88888888-8888-4888-8888-888888888888';
let h: RebateHarness;
let uuid: string;

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_growth_flow');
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
        `INSERT INTO partner_counterparty ("partnerId", "validTo") VALUES (1, NULL)`,
    );
    await h.dataSource.query(
        `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
         VALUES ($1, 'rebate-growth', 1, 'Growth rebate', $2, 'published')`,
        [GROWTH_TEMPLATE, JSON.stringify({ metrics: ['growth'], intervals: ['quarter'] })],
    );
    uuid = await h.agreements.saveDraft(
        ctx,
        {
            partnerUuid: PARTNER,
            templateUuid: GROWTH_TEMPLATE,
            currency: 'RUB',
            periodFrom: '2027-01-01',
            periodTo: '2027-12-31',
            settlementInterval: 'quarter',
            metric: 'growth',
            scale: [
                { threshold: 5, ratePercent: 1 },
                { threshold: 15, ratePercent: 2.5 },
            ],
            limitAmount: 5_000_000,
            goalPartnerCommitmentUuid: null,
            goalSnapshotAmount: null,
            goalAmount: null,
            growth: { basePeriod: 'previous', minimumBase: 200_000 },
        },
        7,
    );
});

const outbox = (): Promise<Array<{ requestBody: Record<string, unknown> }>> =>
    h.dataSource.query(
        `SELECT "requestBody" FROM external_rebate_agreement_approval_request ORDER BY id`,
    );

describe('growth rebate approvals', () => {
    it('files a growth agreement with the ladder, the base rule and an unknown estimate', async () => {
        await h.approvals.submit(ctx, uuid);
        const [row, ...rest] = await outbox();
        expect(rest).toEqual([]);
        expect(row.requestBody).toMatchObject({
            rebateAgreement: {
                metric: 'growth',
                growth: {
                    basePeriod: 'previous',
                    baseFixedAfterPeriod: true,
                    minimumBase: 200_000,
                    stepsPercent: [
                        { growthPercent: 5, ratePercent: 1 },
                        { growthPercent: 15, ratePercent: 2.5 },
                    ],
                    judgedPerInterval: true,
                },
                facts: { maxRatePercent: 2.5, concessionEstimate: null },
                approverFacts: { plannedEffect: null },
            },
        });
        expect(approvalBodyViolations(row.requestBody)).toEqual([]);
    });

    it('a repeated filing of the same version leaves one row', async () => {
        await h.approvals.submit(ctx, uuid);
        await expect(h.approvals.submit(ctx, uuid)).rejects.toMatchObject({
            code: 'BAD_TRANSITION',
        });
        expect(await outbox()).toHaveLength(1);
    });

    it('files a growth settlement with the fixed base figure and its human source', async () => {
        await h.dataSource.query(
            `UPDATE rebate_agreement SET status = 'approved' WHERE uuid = $1`,
            [uuid],
        );
        await h.dataSource.query(
            `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo",
                "factBase", "ratePercent", "settledBefore", amount, "baseFigure")
             VALUES ($1, '3000000001', $2, 1, '2027-01-01', '2027-03-31', 1200000, 2.5, 0, 30000, $3)`,
            [
                SETTLEMENT,
                uuid,
                JSON.stringify({
                    base: 900_000,
                    minimumBase: 1_000_000,
                    effective: 1_000_000,
                    baseFrom: '2026-10-02',
                    baseTo: '2026-12-31',
                    basePeriod: 'previous',
                    dataDate: '2027-04-02T03:04:05.000Z',
                    source: 'sales-analytics',
                }),
            ],
        );
        await h.settlements.submit(ctx, SETTLEMENT, 0);
        const [row] = await outbox();
        expect(row.requestBody).toMatchObject({
            rebateSettlement: {
                baseFigure: {
                    amount: 1_000_000,
                    source: 'Оборот предыдущего периода по статистике продаж',
                    dataDate: '2027-04-02',
                },
            },
        });
        expect(approvalBodyViolations(row.requestBody)).toEqual([]);
    });
});
