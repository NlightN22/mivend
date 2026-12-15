import { dropTestSchema } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import { PARTNER, TEMPLATE, TRUNCATE, ctx, startRebateHarness } from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

export let h: RebateHarness;
export let uuid: string;

export async function startFlow(): Promise<void> {
    h = await startRebateHarness('external_rebate_agreement_flow');
}

export async function stopFlow(): Promise<void> {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
}

export async function resetFlow(): Promise<void> {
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
}

export const agreement = async (): Promise<{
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
export const outbox = (): Promise<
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
export async function submitted(): Promise<void> {
    await h.approvals.submit(ctx, uuid);
    await h.dataSource.query(
        `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
}
