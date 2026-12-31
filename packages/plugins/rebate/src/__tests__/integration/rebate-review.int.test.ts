import { describe, expect, it } from 'vitest';

import { createTestConnection } from 'shared';

import { RebateFactPort } from '../../rebate-fact-source';
import { RebatePaymentPort } from '../../rebate-payment-port';
import { RebateSettlementApprovalService } from '../../rebate-settlement-approval.service';
import { AGREEMENT, ctx, reviewFixture } from './rebate-review-support';

// Real Postgres: preparation and approval of a calculation; no step here ever gets an answer from the ERP.
const f = reviewFixture('rebate_review');
const { stored, code, decide, approve, firstQuarter } = f;

describe('approval of a settlement', () => {
    it('confirms on f.approval and calculates the next period while the ERP has never replied', async () => {
        const first = await firstQuarter();
        expect(f.published).toEqual([]);
        expect(await f.outbound.load(ctx, first)).toBeNull();
        await approve(first);
        expect((await f.outbound.load(ctx, first))?.amount).toBe(20_000);
        const [second] = await f.settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        await approve(second);
        expect(await stored(first)).toMatchObject({ erpTransferStatus: 'not_sent' });
        expect(await stored(second)).toMatchObject({
            amount: 10_000,
            status: 'confirmed',
            erpTransferStatus: 'not_sent',
        });
        expect(f.published).toEqual([first, second]);
    });

    it('calculates the next period while the earlier one is still unchecked', async () => {
        await firstQuarter();
        expect(await f.settlements.settleDue(ctx, AGREEMENT, '2027-07-05')).toHaveLength(1);
    });

    it('files one version for parallel submissions and freezes the calculation', async () => {
        const uuid = await firstQuarter();
        const results = await Promise.all(
            [1, 2, 3].map(() => code(f.approval.submit(ctx, uuid, 0))),
        );
        expect(results.filter(r => r === 'ok')).toHaveLength(1);
        expect(f.filed).toEqual([uuid]);
        expect(await stored(uuid)).toMatchObject({ status: 'approval', revision: 1 });
        expect(await code(f.review.adjust(ctx, uuid, 1, 100, 'late'))).toBe('ON_APPROVAL');
        expect(await code(f.review.recalculate(ctx, uuid, 1))).toBe('ON_APPROVAL');
    });

    it('sends one event for parallel results and keeps the result final', async () => {
        const uuid = await firstQuarter();
        await f.approval.submit(ctx, uuid, 0);
        const results = await Promise.all([1, 2, 3, 4].map(() => decide(uuid, 1, 'approved')));
        expect(results.filter(r => r.applied)).toHaveLength(1);
        expect(f.published).toEqual([uuid]);
        expect((await decide(uuid, 1, 'rejected', 'late')).applied).toBe(false);
        expect(await code(f.review.adjust(ctx, uuid, 2, 100, 'late'))).toBe('ALREADY_CONFIRMED');
    });

    it('lets only one of two concurrent writers change what both have seen', async () => {
        const uuid = await firstQuarter();
        const results = await Promise.all([
            code(f.review.adjust(ctx, uuid, 0, -500, 'a')),
            code(f.review.adjust(ctx, uuid, 0, -700, 'b')),
            code(f.approval.submit(ctx, uuid, 0)),
        ]);
        expect(results.filter(r => r === 'ok')).toHaveLength(1);
        const row = await stored(uuid);
        const [{ total }] = await f.db.query(
            `SELECT COALESCE(SUM(amount), 0)::int AS total FROM rebate_settlement_adjustment`,
        );
        expect(row.adjustmentAmount).toBe(total);
        expect(row.revision).toBe(1);
    });

    it('returns a rejected calculation with the comment for a higher version', async () => {
        const uuid = await firstQuarter();
        await f.approval.submit(ctx, uuid, 0);
        await decide(uuid, 1, 'rejected', 'check the base');
        expect(await stored(uuid)).toMatchObject({
            status: 'returned',
            reviewNote: 'check the base',
            revision: 2,
        });
        expect(f.published).toEqual([]);
        await f.review.adjust(ctx, uuid, 2, -5_000, 'excluded goods');
        await f.approval.submit(ctx, uuid, 3);
        expect((await decide(uuid, 1, 'approved')).applied).toBe(false);
        await decide(uuid, 4, 'approved');
        expect((await f.outbound.load(ctx, uuid))?.amount).toBe(15_000);
    });

    it('sends an adjusted amount that equals the sum of the lines the ERP receives', async () => {
        const uuid = await firstQuarter();
        await f.review.adjust(ctx, uuid, 0, -5_001, 'excluded goods');
        await approve(uuid);
        const sent = await f.outbound.load(ctx, uuid);
        const lines = await f.outbound.loadLines(ctx, uuid);
        expect(sent?.amount).toBe(14_999);
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.reduce((total, l) => total + l.rebateAmount, 0)).toBe(sent?.amount);
        expect(lines.every(l => l.documentType === 'sale')).toBe(true);
    });

    it('keeps an adjustment out of the next period and refuses a negative result', async () => {
        const uuid = await firstQuarter();
        expect(await code(f.review.adjust(ctx, uuid, 0, -20_001, 'x'))).toBe('ADJUSTMENT_NEGATIVE');
        await f.review.adjust(ctx, uuid, 0, -5_000, 'x');
        const [second] = await f.settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        expect((await stored(second)).amount).toBe(10_000);
    });

    it('never lets adjustments and later periods exceed the limit', async () => {
        await f.db.query(`UPDATE rebate_agreement SET "limitAmount" = 28000`);
        const uuid = await firstQuarter();
        expect(await code(f.review.adjust(ctx, uuid, 0, 9_000, 'x'))).toBe('ADJUSTMENT_OVER_LIMIT');
        await f.review.adjust(ctx, uuid, 0, 3_000, 'x');
        const [second] = await f.settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        expect((await stored(second)).amount).toBe(5_000);
    });

    it('refuses to submit a calculation adjusted to nothing', async () => {
        const uuid = await firstQuarter();
        await f.review.adjust(ctx, uuid, 0, -20_000, 'x');
        expect(await code(f.approval.submit(ctx, uuid, 1))).toBe('NOTHING_PAYABLE');
        expect(await stored(uuid)).toMatchObject({ status: 'created', revision: 1 });
        expect(f.filed).toEqual([]);
    });

    it('lets an unchanged returned calculation be submitted again', async () => {
        const uuid = await firstQuarter();
        await f.approval.submit(ctx, uuid, 0);
        await decide(uuid, 1, 'rejected', 'explain');
        await f.approval.submit(ctx, uuid, 2);
        expect(await stored(uuid)).toMatchObject({ status: 'approval', revision: 3 });
    });

    it('recalculates the latest unconfirmed period from the current facts only', async () => {
        const uuid = await firstQuarter();
        f.turnoverAt['2027-03-31'] = 800_000;
        await f.approval.submit(ctx, uuid, 0);
        await decide(uuid, 1, 'rejected', 'late returns');
        await f.review.recalculate(ctx, uuid, 2);
        expect(await stored(uuid)).toMatchObject({
            amount: 16_000,
            factBase: 800_000,
            status: 'created',
            reviewNote: null,
        });
        delete f.turnoverAt['2027-03-31'];
        expect(await code(f.review.recalculate(ctx, uuid, 3))).toBe('FACT_UNKNOWN');
        f.turnoverAt['2027-03-31'] = 800_000;
        await f.settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        expect(await code(f.review.recalculate(ctx, uuid, 3))).toBe('NOT_LATEST');
    });

    it('re-publishes only confirmed f.settlements that were not acknowledged', async () => {
        const uuid = await firstQuarter();
        await f.db.query(`UPDATE rebate_settlement SET "createdAt" = now() - interval '2 days'`);
        await f.run['republishUnsent'](ctx);
        expect(f.published).toEqual([]);
        await approve(uuid);
        await f.db.query(`UPDATE rebate_settlement SET "reviewedAt" = now() - interval '2 days'`);
        f.published = [];
        await f.run['republishUnsent'](ctx);
        expect(f.published).toEqual([uuid]);
    });
});

describe('recipient that left the partner', () => {
    async function named(): Promise<string> {
        await f.db.query(`TRUNCATE partner, counterparty, partner_counterparty RESTART IDENTITY`);
        await f.db.query(`INSERT INTO partner (uuid) SELECT "partnerUuid" FROM rebate_agreement`);
        await f.db.query(`INSERT INTO counterparty ("erpId") VALUES ('cp-1')`);
        await f.db.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo")
             VALUES (1, 1, '2020-01-01', NULL)`,
        );
        await f.db.query(`UPDATE rebate_agreement SET "recipientCounterpartyId" = 1`);
        return firstQuarter();
    }
    const leave = (): Promise<unknown> =>
        f.db.query(`UPDATE partner_counterparty SET "validTo" = current_date`);

    it('goes to f.approval while the recipient belongs to the partner', async () => {
        const uuid = await named();
        expect(await code(f.approval.submit(ctx, uuid, 0))).toBe('ok');
        expect(f.filed).toEqual([uuid]);
    });

    it('is held back from f.approval with a reason, and the recipient is not replaced', async () => {
        const uuid = await named();
        await leave();
        expect(await code(f.approval.submit(ctx, uuid, 0))).toBe('RECIPIENT_LEFT_PARTNER');
        expect(f.filed).toEqual([]);
        expect(await stored(uuid)).toMatchObject({ status: 'created', revision: 0 });
        const [{ id }] = await f.db.query(
            `SELECT "recipientCounterpartyId" AS id FROM rebate_agreement`,
        );
        expect(id).toBe(1);
    });

    it('is not handed to the ERP when the recipient leaves after the approval', async () => {
        const uuid = await named();
        await approve(uuid);
        expect((await f.outbound.load(ctx, uuid))?.recipientErpId).toBe('cp-1');
        await leave();
        expect((await f.outbound.load(ctx, uuid))?.recipientErpId).toBeNull();
    });

    it('holds a settlement while the partner has an overdue debt and releases it once the debt is paid', async () => {
        const uuid = await named();
        let overdue: number | null = 70_000;
        const payments = new RebatePaymentPort(new RebateFactPort());
        payments.register({ paidShares: async () => new Map(), overdueDebt: async () => overdue });
        const held = new RebateSettlementApprovalService(
            createTestConnection(f.db),
            { publish: async () => undefined } as never,
            { enqueue: async () => undefined } as never,
            { getActorErpId: async () => 'staff-1' } as never,
            payments,
        );
        expect(await code(held.submit(ctx, uuid, 0))).toBe('OVERDUE_DEBT');
        overdue = null;
        expect(await code(held.submit(ctx, uuid, 0))).toBe('OVERDUE_DEBT');
        expect(await stored(uuid)).toMatchObject({ status: 'created', revision: 0 });
        overdue = 0;
        expect(await code(held.submit(ctx, uuid, 0))).toBe('ok');
    });

    it('goes again once the recipient is a counterparty of the partner again', async () => {
        const uuid = await named();
        await leave();
        expect(await code(f.approval.submit(ctx, uuid, 0))).toBe('RECIPIENT_LEFT_PARTNER');
        await f.db.query(`UPDATE partner_counterparty SET "validTo" = NULL`);
        expect(await code(f.approval.submit(ctx, uuid, 0))).toBe('ok');
    });
});
