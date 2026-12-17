import { describe, expect, it } from 'vitest';

import {
    activate,
    agreements,
    ctx,
    db,
    draft,
    GROWTH_TEMPLATE,
    installAssortmentHarness,
    setTurnover,
    settlements,
    source,
} from './rebate-assortment-harness';
import { sale, saleReturn } from './settlement-lines-support';

installAssortmentHarness();

const Q1 = '2027-01-01';
const BASE_Q1 = '2026-01-01';
const rows = (): Promise<Array<{ kind: string; amount: string; status: string }>> =>
    db.query(`SELECT kind, amount::text, status FROM rebate_settlement ORDER BY id`);

// Base 100000, scale 10% -> 2%, 20% -> 4%; turnover 130000 is 30% growth, 4% = 5200.
async function paidFirstQuarter(): Promise<string> {
    const uuid = await agreements.saveDraft(
        ctx,
        draft({
            templateUuid: GROWTH_TEMPLATE,
            metric: 'growth',
            assortment: null,
            scale: [
                { threshold: 10, ratePercent: 2 },
                { threshold: 20, ratePercent: 4 },
            ],
            growth: { basePeriod: 'year-before', minimumBase: null },
        }),
        null,
    );
    await activate(uuid);
    setTurnover({ [Q1]: 130_000, [BASE_Q1]: 100_000 });
    source.docs = [sale('a1', '2027-02-01', 'p1', 80_000), sale('a2', '2027-02-10', 'p2', 50_000)];
    await settlements.settleDue(ctx, uuid, '2027-04-05');
    await db.query(`UPDATE rebate_settlement SET status = 'confirmed'`);
    return uuid;
}

describe('growth recovery on real Postgres', () => {
    it('withholds the difference when the return lowers the step, once per return', async () => {
        const uuid = await paidFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-20', 'p2', 15_000, 'a2'));
        await settlements.settleDue(ctx, uuid, '2027-05-01');
        await settlements.settleDue(ctx, uuid, '2027-05-02');
        expect((await rows()).map(r => [r.kind, r.amount, r.status])).toEqual([
            ['regular', '5200', 'confirmed'],
            ['recovery', '-2900', 'confirmed'],
        ]);
        const [line] = await db.query(
            `SELECT "documentId", "rebateAmount"::text AS r FROM rebate_settlement_line l JOIN rebate_settlement s ON s.uuid = l."settlementUuid" WHERE s.kind = 'recovery'`,
        );
        expect(line).toEqual({ documentId: 'r1', r: '-2900' });
    });

    it('withholds the whole rebate when growth falls below the first step, judged on the stored base', async () => {
        const uuid = await paidFirstQuarter();
        setTurnover({ [Q1]: 130_000, [BASE_Q1]: 10 });
        source.docs.push(saleReturn('r1', '2027-04-20', 'p2', 40_000, 'a2'));
        await settlements.settleDue(ctx, uuid, '2027-05-01');
        expect((await rows()).map(r => [r.kind, r.amount])).toEqual([
            ['regular', '5200'],
            ['recovery', '-5200'],
        ]);
    });

    it('a second return withholds only what is still owed', async () => {
        const uuid = await paidFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-20', 'p2', 15_000, 'a2'));
        await settlements.settleDue(ctx, uuid, '2027-05-01');
        source.docs.push(saleReturn('r2', '2027-05-10', 'p2', 10_000, 'a2'));
        await settlements.settleDue(ctx, uuid, '2027-05-15');
        expect((await rows()).map(r => [r.kind, r.amount])).toEqual([
            ['regular', '5200'],
            ['recovery', '-2900'],
            ['recovery', '-2300'],
        ]);
    });

    it('serializes concurrent runs without a lost update', async () => {
        const uuid = await paidFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-20', 'p2', 15_000, 'a2'));
        await Promise.all([1, 2, 3, 4].map(() => settlements.settleDue(ctx, uuid, '2027-05-01')));
        expect((await rows()).map(r => [r.kind, r.amount])).toEqual([
            ['regular', '5200'],
            ['recovery', '-2900'],
        ]);
    });

    it('creates nothing when the stored base is missing', async () => {
        const uuid = await paidFirstQuarter();
        await db.query(`DELETE FROM rebate_growth_base`);
        source.docs.push(saleReturn('r1', '2027-04-20', 'p2', 15_000, 'a2'));
        await settlements.settleDue(ctx, uuid, '2027-05-01');
        expect((await rows()).map(r => r.kind)).toEqual(['regular']);
    });
});
