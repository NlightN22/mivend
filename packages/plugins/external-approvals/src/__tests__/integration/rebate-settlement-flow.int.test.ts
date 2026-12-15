import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { approvalBodyViolations } from '../../request-contract/request-contract';
import { APPROVAL_ID, IDEMPOTENCY_KEY } from '../fixtures/approval-event';
import { PARTNER, TEMPLATE, ctx, resultFor, startRebateHarness } from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the settlement lock and the (settlement, revision) outbox row decide who wins.
const AGREEMENT = '77777777-7777-4777-8777-777777777777';
const SETTLEMENT = '88888888-8888-4888-8888-888888888888';
let h: RebateHarness;

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_settlement_flow');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource
        .query(`TRUNCATE partner, partner_counterparty, rebate_template, rebate_agreement, rebate_settlement,
        rebate_settlement_adjustment, external_rebate_agreement_approval_request, external_approval_result`);
    h.published.length = 0;
    h.answer.status = 201;
    await h.dataSource.query(`INSERT INTO partner (uuid, name) VALUES ($1, 'Partner A')`, [
        PARTNER,
    ]);
    await h.dataSource.query(
        `INSERT INTO partner_counterparty ("partnerId") SELECT id FROM partner`,
    );
    await h.dataSource.query(
        `INSERT INTO rebate_template (uuid, key, version) VALUES ($1, 'rebate-turnover', 1)`,
        [TEMPLATE],
    );
    await h.dataSource.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", "templateUuid", currency, "recipientCounterpartyId")
         VALUES ($1, '1000000001', $2, $3, 'RUB', 1)`,
        [AGREEMENT, PARTNER, TEMPLATE],
    );
    await h.dataSource.query(
        `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "agreementVersion", "periodFrom", "periodTo",
            "factBase", "ratePercent", "settledBefore", amount)
         VALUES ($1, '3000000001', $2, 1, '2027-01-01', '2027-03-31', 1000000, 2, 0, 20000)`,
        [SETTLEMENT, AGREEMENT],
    );
});

const settlement = async (): Promise<{ status: string; revision: number; note: string | null }> =>
    (
        await h.dataSource.query(
            `SELECT status, revision, "reviewNote" AS note FROM rebate_settlement`,
        )
    )[0];
const outbox = (): Promise<
    Array<{ documentVersion: number; requestBody: Record<string, unknown> }>
> =>
    h.dataSource.query(
        `SELECT "documentVersion", "requestBody" FROM external_rebate_agreement_approval_request ORDER BY id`,
    );
async function submitted(revision = 0): Promise<void> {
    await h.settlements.submit(ctx, SETTLEMENT, revision);
    await h.dataSource.query(
        `UPDATE external_rebate_agreement_approval_request SET status = 'accepted', "approvalId" = $1, "idempotencyKey" = $2`,
        [APPROVAL_ID, IDEMPOTENCY_KEY],
    );
}
const result = (outcome: 'approved' | 'rejected', version: number, over = {}): string =>
    resultFor(SETTLEMENT, outcome, { entityVersion: version, ...over });

describe('settlement approval', () => {
    it('files one valid request for parallel submissions', async () => {
        await Promise.allSettled([1, 2, 3].map(() => h.settlements.submit(ctx, SETTLEMENT, 0)));
        const rows = await outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].requestBody).toMatchObject({
            approvalType: 'rebate.settlement',
            documentId: SETTLEMENT,
            documentNumber: '3000000001',
            documentVersion: 1,
            currency: 'RUB',
            rebateSettlement: {
                partner: { id: PARTNER, name: 'Partner A' },
                basis: {
                    kind: 'agreement',
                    id: AGREEMENT,
                    number: '1000000001',
                },
                turnover: 1000000,
                calculatedAmount: 20000,
                totalAmount: 20000,
                recipient: { id: 'cp-1', name: 'Office' },
            },
        });
        expect(approvalBodyViolations(rows[0].requestBody)).toEqual([]);
    });

    it('confirms on approval and ignores a redelivery', async () => {
        await submitted();
        expect(await h.results.tryHandle(ctx, result('approved', 1))).toBe('applied');
        expect(await h.results.tryHandle(ctx, result('approved', 1))).not.toBe('applied');
        expect(await settlement()).toMatchObject({ status: 'confirmed' });
        expect(h.published).toEqual([SETTLEMENT]);
    });

    it('returns a rejection with the comment and files a higher version', async () => {
        await submitted();
        await h.results.tryHandle(ctx, result('rejected', 1));
        expect(await settlement()).toEqual({
            status: 'returned',
            revision: 2,
            note: 'Rate is too high',
        });
        await h.settlements.submit(ctx, SETTLEMENT, 2);
        expect((await outbox()).map(row => row.documentVersion)).toEqual([1, 3]);
        const late = result('approved', 1, { eventId: '99999999-9999-4999-8999-999999999999' });
        expect(await h.results.tryHandle(ctx, late)).not.toBe('applied');
        expect(await settlement()).toMatchObject({ status: 'approval' });
        expect(h.published).toEqual([]);
    });

    it('returns a request the service refuses', async () => {
        await h.settlements.submit(ctx, SETTLEMENT, 0);
        h.answer.status = 400;
        await h.sender.processDue();
        expect(await settlement()).toMatchObject({ status: 'returned' });
        expect(h.published).toEqual([]);
    });
});
