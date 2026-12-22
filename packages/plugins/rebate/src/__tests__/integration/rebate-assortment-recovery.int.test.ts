import { describe, expect, it } from 'vitest';

import {
    activate,
    agreements,
    ctx,
    db,
    draft,
    installAssortmentHarness,
    setBought,
    settlements,
    source,
} from './rebate-assortment-harness';
import { sale, saleReturn } from './settlement-lines-support';

installAssortmentHarness();

// Real Postgres: a return after an assortment payout withholds the rebate of the period when the condition is lost.
const rows = (): Promise<
    Array<{ kind: string; amount: string; status: string; linked: string | null }>
> =>
    db.query(
        `SELECT kind, amount::text, status, "correctsSettlementUuid" AS linked FROM rebate_settlement ORDER BY id`,
    );

async function paidFirstQuarter(): Promise<string> {
    const uuid = await agreements.saveDraft(ctx, draft(), null);
    await activate(uuid);
    setBought({ '2027-01-01': 2, '2027-04-01': 2 });
    source.docs = [sale('a1', '2027-02-01', 'p1', 60_000), sale('a2', '2027-02-10', 'p2', 40_000)];
    await settlements.settleDue(ctx, uuid, '2027-04-05');
    await db.query(`UPDATE rebate_settlement SET status = 'confirmed'`);
    return uuid;
}

describe('assortment recovery on real Postgres', () => {
    it('withholds the whole rebate once when a return drops the item count below the target', async () => {
        const uuid = await paidFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-20', 'p2', 40_000, 'a2'));
        await settlements.settleDue(ctx, uuid, '2027-05-01');
        await settlements.settleDue(ctx, uuid, '2027-05-02');
        const all = await rows();
        expect(all.map(r => [r.kind, r.amount, r.status])).toEqual([
            ['regular', '2000', 'confirmed'],
            ['recovery', '-2000', 'confirmed'],
        ]);
        expect(all[1].linked).not.toBeNull();
        const [line] = await db.query(
            `SELECT "documentId", "rebateAmount"::text AS r FROM rebate_settlement_line l JOIN rebate_settlement s ON s.uuid = l."settlementUuid" WHERE s.kind = 'recovery'`,
        );
        expect(line).toEqual({ documentId: 'r1', r: '-2000' });
        const [counts] = await db.query(
            `SELECT assortment FROM rebate_settlement WHERE kind = 'recovery'`,
        );
        expect(counts.assortment).toEqual({ met: 1, total: 2, target: 2 });
    });

    it('withholds only the difference when the condition stays met but the base shrinks', async () => {
        const uuid = await paidFirstQuarter();
        source.docs = [
            sale('a1', '2027-02-01', 'p1', 60_000),
            sale('a2', '2027-02-10', 'p2', 20_000),
            sale('a3', '2027-02-11', 'p2', 20_000),
            saleReturn('r1', '2027-04-20', 'p2', 20_000, 'a2'),
        ];
        await settlements.settleDue(ctx, uuid, '2027-05-01');
        expect((await rows()).map(r => [r.kind, r.amount])).toEqual([
            ['regular', '2000'],
            ['recovery', '-400'],
        ]);
    });

    it('recovers for an ended agreement with no later settlement', async () => {
        const uuid = await paidFirstQuarter();
        await db.query(`UPDATE rebate_agreement SET status = 'ended'`);
        source.docs.push(saleReturn('r1', '2027-06-20', 'p1', 60_000, 'a1'));
        await settlements.settleDue(ctx, uuid, '2027-07-01');
        expect((await rows()).map(r => [r.kind, r.amount])).toEqual([
            ['regular', '2000'],
            ['recovery', '-2000'],
        ]);
    });

    it('does not touch the earlier period when the return names goods of that period', async () => {
        const uuid = await paidFirstQuarter();
        source.docs.push(
            sale('b1', '2027-05-01', 'p1', 50_000),
            sale('b2', '2027-05-02', 'p2', 50_000),
        );
        await settlements.settleDue(ctx, uuid, '2027-07-05');
        await db.query(`UPDATE rebate_settlement SET status = 'confirmed'`);
        source.docs.push(saleReturn('r1', '2027-07-10', 'p2', 40_000, 'a2'));
        await settlements.settleDue(ctx, uuid, '2027-07-15');
        expect((await rows()).map(r => [r.kind, r.amount])).toEqual([
            ['regular', '2000'],
            ['regular', '2000'],
        ]);
    });

    it('waits while a quantity is unknown', async () => {
        const uuid = await paidFirstQuarter();
        source.docs.push({ ...saleReturn('r1', '2027-04-20', 'p2', 40_000, 'a2'), quantity: null });
        await settlements.settleDue(ctx, uuid, '2027-05-01');
        expect((await rows()).map(r => r.kind)).toEqual(['regular']);
    });
});
