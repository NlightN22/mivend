import { describe, expect, it } from 'vitest';

import { AGREEMENT, ctx, reviewFixture } from './rebate-review-support';

const f = reviewFixture('rebate_growth_review');

// Q1 turnover 1 500 000 against 1 000 000 a year before is 50% growth, so the 2% step pays 30 000.
async function growthSettlement(): Promise<string> {
    await f.db.query(
        `UPDATE rebate_agreement SET metric = 'growth', scale = $2, growth = $3 WHERE uuid = $1`,
        [
            AGREEMENT,
            JSON.stringify([{ threshold: 10, ratePercent: 2 }]),
            JSON.stringify({ basePeriod: 'year-before', minimumBase: null }),
        ],
    );
    f.turnoverAt = { '2027-03-31': 1_500_000, '2026-03-31': 1_000_000 };
    return f.firstQuarter();
}

describe('recalculating a growth settlement', () => {
    it('reuses the fixed base, and reads it again only on request', async () => {
        const uuid = await growthSettlement();
        expect(Number((await f.stored(uuid)).amount)).toBe(30_000);
        f.turnoverAt['2026-03-31'] = 1_450_000;
        await f.review.recalculate(ctx, uuid, (await f.stored(uuid)).revision);
        const kept = await f.stored(uuid);
        expect(Number(kept.amount)).toBe(30_000);
        expect(kept.baseFigure?.effective).toBe(1_000_000);
        await f.review.recalculate(ctx, uuid, kept.revision, true);
        const reread = await f.stored(uuid);
        expect(Number(reread.amount)).toBe(0);
        expect(reread.baseFigure?.effective).toBe(1_450_000);
    });

    it('is refused as unknown when the base cannot be read again', async () => {
        const uuid = await growthSettlement();
        delete f.turnoverAt['2026-03-31'];
        const code = await f.code(
            f.review.recalculate(ctx, uuid, (await f.stored(uuid)).revision, true),
        );
        expect(code).toBe('FACT_UNKNOWN');
        expect(Number((await f.stored(uuid)).amount)).toBe(30_000);
    });
});
