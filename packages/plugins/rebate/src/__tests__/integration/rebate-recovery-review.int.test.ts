import { describe, expect, it } from 'vitest';

import { ctx, reviewFixture } from './rebate-review-support';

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

    it('refuses to adjust, recalculate or submit a recovery as a payout', async () => {
        const uuid = await firstQuarter();
        await f.db.query(
            `UPDATE rebate_settlement SET kind = 'recovery', amount = -3000 WHERE uuid = $1`,
            [uuid],
        );
        expect(await code(f.review.adjust(ctx, uuid, 0, -100, 'x'))).toBe('RECOVERY_FIXED');
        expect(await code(f.review.recalculate(ctx, uuid, 0))).toBe('RECOVERY_FIXED');
        expect(await code(f.approval.submit(ctx, uuid, 0))).toBe('ok');
        await f.db.query(
            `UPDATE rebate_settlement SET kind = 'recovery', amount = 3000, status = 'created' WHERE uuid = $1`,
            [uuid],
        );
        expect(await code(f.approval.submit(ctx, uuid, (await stored(uuid)).revision))).toBe(
            'NOTHING_PAYABLE',
        );
    });
});
