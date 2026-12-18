import { describe, expect, it } from 'vitest';

import {
    activate,
    agreements,
    approvals,
    ctx,
    db,
    draft,
    GROWTH_TEMPLATE,
    installAssortmentHarness,
    overlapPort,
    overlaps,
    PARTNER,
    setTurnover,
    settlements,
    source,
    TURNOVER_TEMPLATE,
} from './rebate-assortment-harness';
import { sale, saleReturn } from './settlement-lines-support';
import type { OverlapMode } from '../../overlap/rebate-overlap-policy';

installAssortmentHarness();

const Q1 = '2027-01-01';
const BASE_Q1 = '2026-01-01';
const rows = (): Promise<
    Array<{ kind: string; amount: string; uuid: string; corrects: string | null; version: number }>
> =>
    db.query(
        `SELECT kind, amount::text, uuid, "correctsSettlementUuid" AS corrects, "recalculationVersion" AS version FROM rebate_settlement ORDER BY id`,
    );

// Growth: base 100000, 10% -> 2%, 20% -> 4%. Turnover agreement: 3% flat. Both overlap on the whole Q1.
async function settledWithOverlap(mode: OverlapMode, capPercent: number | null): Promise<string> {
    const growth = await agreements.saveDraft(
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
    await activate(growth);
    overlapPort.register({ enqueue: async () => undefined });
    const other = await agreements.saveDraft(
        ctx,
        draft({
            templateUuid: TURNOVER_TEMPLATE,
            metric: 'turnover',
            scale: [{ threshold: 0, ratePercent: 3 }],
            assortment: null,
        }),
        null,
    );
    const request = await overlaps.request(
        ctx,
        { partnerUuid: PARTNER, kind: 'agreement', uuid: other, mode, capPercent, priority: [] },
        null,
    );
    await overlaps.applyDecision(ctx, request, 'approved', 'work-1');
    await approvals.submit(ctx, other);
    await activate(other);
    setTurnover({ [Q1]: 130_000, [BASE_Q1]: 100_000 });
    source.docs = [sale('a1', '2027-02-01', 'p1', 80_000), sale('a2', '2027-02-10', 'p2', 50_000)];
    await settlements.settleDue(ctx, growth, '2027-04-05');
    await db.query(`UPDATE rebate_settlement SET status = 'confirmed' WHERE "agreementUuid" = $1`, [
        growth,
    ]);
    return growth;
}

async function returnGoods(growth: string): Promise<void> {
    setTurnover({ [Q1]: 115_000, [BASE_Q1]: 100_000 });
    source.docs.push(saleReturn('r1', '2027-04-20', 'p2', 15_000, 'a2'));
    await settlements.settleDue(ctx, growth, '2027-05-01');
    await settlements.settleDue(ctx, growth, '2027-05-02');
}

describe('growth recovery under an overlap policy on real Postgres', () => {
    // Cap 4% x 130000 = 5200 over growth 5200 + turnover 3900 = 9100: growth floor(5200*5200/9100) = 2971, turnover 2228, the 1 left to growth: 2972 paid.
    // After a 15000 return: growth 2% x 115000 = 2300, turnover 3450, cap 4600 over 5750: growth 2300*4600/5750 = 1840 due, so -1132 (uncapped it would be -2900).
    it('recovers against the capped share, once per original and version', async () => {
        const growth = await settledWithOverlap('cap', 4);
        await returnGoods(growth);
        const all = await rows();
        const original = all.find(r => r.kind === 'regular' && r.amount !== '0');
        expect(all.filter(r => r.amount !== '0').map(r => [r.kind, r.amount])).toEqual([
            ['regular', '2972'],
            ['recovery', '-1132'],
        ]);
        const recoveries = all.filter(r => r.kind === 'recovery');
        expect(recoveries).toHaveLength(1);
        expect(recoveries[0]).toMatchObject({ corrects: original?.uuid, version: 1 });
        const [{ n }] = await db.query(
            `SELECT count(DISTINCT ("correctsSettlementUuid", "recalculationVersion"))::int AS n FROM rebate_settlement WHERE kind = 'recovery'`,
        );
        expect(n).toBe(1);
        // Net growth 2972 - 1132 = 1840; with the turnover share 4600 - 1840 = 2760 the set pays exactly the cap 4600.
        const net = all.reduce(
            (sum, r) =>
                sum + (r.kind === 'regular' || r.kind === 'recovery' ? Number(r.amount) : 0),
            0,
        );
        expect(net).toBe(1840);
        expect(net + 2760).toBeLessThanOrEqual(4600);
    });

    // Stacking is not cut: growth 5200 paid, due after the return 2300, so the whole difference -2900 is recovered.
    it('recovers the full growth amount when no cap applies', async () => {
        const growth = await settledWithOverlap('stacking', null);
        await returnGoods(growth);
        expect((await rows()).filter(r => r.amount !== '0').map(r => [r.kind, r.amount])).toEqual([
            ['regular', '5200'],
            ['recovery', '-2900'],
        ]);
    });
});
