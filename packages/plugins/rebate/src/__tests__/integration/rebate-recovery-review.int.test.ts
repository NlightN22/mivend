import { describe, expect, it } from 'vitest';

import { saleReturn } from './settlement-lines-support';
import { AGREEMENT, ctx, reviewFixture } from './rebate-review-support';

// Real Postgres: lines follow the payable amount, and a recovery is fixed.
const f = reviewFixture('rebate_recovery_review');
const { stored, code, firstQuarter } = f;

describe('lines follow the payable amount', () => {
    const lineSum = async (uuid: string): Promise<number> =>
        Number(
            (
                await f.db.query(
                    `SELECT COALESCE(SUM("rebateAmount"), 0)::text AS s FROM rebate_settlement_line WHERE "settlementUuid" = $1`,
                    [uuid],
                )
            )[0].s,
        );

    it('re-allocates after an adjustment and after a recalculation', async () => {
        const uuid = await firstQuarter();
        expect(await lineSum(uuid)).toBe(20_000);
        await f.review.adjust(ctx, uuid, 0, -5_000, 'excluded goods');
        expect(await lineSum(uuid)).toBe(15_000);
        f.turnoverAt['2027-03-31'] = 1_500_000;
        await f.review.recalculate(ctx, uuid, 1);
        expect(await lineSum(uuid)).toBe(25_000);
    });

    it('keeps the calculation when the lines cannot be fetched', async () => {
        const uuid = await firstQuarter();
        f.source.unknown = true;
        expect(await code(f.review.recalculate(ctx, uuid, 0))).toBe('FACT_UNKNOWN');
        expect(await lineSum(uuid)).toBe(20_000);
    });

    it('never files a recovery for approval and never changes it', async () => {
        const uuid = await firstQuarter();
        await f.db.query(
            `UPDATE rebate_settlement SET kind = 'recovery', amount = -3000, status = 'confirmed' WHERE uuid = $1`,
            [uuid],
        );
        expect(await code(f.review.adjust(ctx, uuid, 0, -100, 'x'))).toBe('ALREADY_CONFIRMED');
        expect(await code(f.review.recalculate(ctx, uuid, 0))).toBe('ALREADY_CONFIRMED');
        expect(await code(f.approval.submit(ctx, uuid, 0))).toBe('ALREADY_CONFIRMED');
        await f.db.query(`UPDATE rebate_settlement SET status = 'created' WHERE uuid = $1`, [uuid]);
        expect(await code(f.review.adjust(ctx, uuid, 0, -100, 'x'))).toBe('RECOVERY_FIXED');
        expect(await code(f.review.recalculate(ctx, uuid, 0))).toBe('RECOVERY_FIXED');
        expect(await code(f.approval.submit(ctx, uuid, 0))).toBe('NOTHING_PAYABLE');
        expect(f.filed).toEqual([]);
        expect((await stored(uuid)).status).toBe('created');
    });
});

describe('a recovery goes to the ERP without approval', () => {
    it('is confirmed at creation, loads as type recovery and never reaches the approval request', async () => {
        const original = await firstQuarter();
        await f.approve(original);
        f.published = [];
        f.filed = [];
        f.source.docs.push(saleReturn('r1', '2027-04-10', 'p1', 1_000_000, 's0'));
        const [recovery] = await f.settlements.settleDue(ctx, AGREEMENT, '2027-04-20');
        expect((await stored(recovery)).status).toBe('confirmed');
        expect(f.filed).toEqual([]);
        expect(f.published).toEqual([recovery]);
        expect(await f.outbound.load(ctx, recovery)).toMatchObject({
            kind: 'recovery',
            linkedSettlementUuid: original,
            amount: -20_000,
        });
        const lines = await f.outbound.loadLines(ctx, recovery);
        expect(lines.reduce((total, l) => total + l.rebateAmount, 0)).toBe(-20_000);
        expect(lines.every(l => l.documentType === 'return' && l.rebateAmount < 0)).toBe(true);
        expect(await f.settlements.settleDue(ctx, AGREEMENT, '2027-04-21')).toEqual([]);
        expect(f.published).toEqual([recovery]);
    });
});
