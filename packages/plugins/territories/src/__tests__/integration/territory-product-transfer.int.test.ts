import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, type ProductRuleFilter } from 'shared';

import { todayIso } from '../../date-rules';
import { firstDayOfNextMonth } from '../../effective-date.rules';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import type { ProductTransferInput } from '../../product/product-transfer-types';
import { createFixture, type Fixture } from './fixture';
import { transferHelpers } from './transfer-helpers';

// Real Postgres: the product sets, the exclusion constraint and the channel lock decide what a transfer may move.
let f: Fixture;
let from: number;
let to: number;
let third: number;
let p: Record<string, number>;
const NEXT = firstDayOfNextMonth(todayIso());
const SINCE = '2026-01-01';
const BRAND: ProductRuleFilter = { manufacturerIds: [10] };

const { statusOf, approve } = transferHelpers(() => f);

const covered = async (territoryId: number, day: string): Promise<number[]> => {
    const rows: Array<{ id: number }> = await f.dataSource.query(
        `SELECT "productId" AS id FROM "territory_product_range"
         WHERE "territoryId" = $1 AND "validFrom" <= $2::date AND ("validTo" IS NULL OR "validTo" > $2::date)
         ORDER BY 1`,
        [territoryId, day],
    );
    return rows.map(r => r.id);
};
const holder = async (counterpartyId: number, productId: number, day: string): Promise<number[]> =>
    (
        await f.dataSource.query(
            `SELECT "territoryId" AS id FROM "territory_counterparty_product"
             WHERE "counterpartyId" = $1 AND "productId" = $2
               AND "validFrom" <= $3::date AND ("validTo" IS NULL OR "validTo" > $3::date)`,
            [counterpartyId, productId, day],
        )
    ).map((r: { id: number }) => r.id);
const include = (territoryId: number, filter: ProductRuleFilter): Promise<unknown> =>
    f.productRules.set(f.ctx, territoryId, [{ exclude: false, filter }], SINCE);
const customer = async (...territories: number[]): Promise<number> => {
    const cp = Number((await f.counterparty(true)).id);
    for (const id of territories) await f.members.add(f.ctx, id, [cp], SINCE);
    return cp;
};
const input = (target: number, ...selection: ProductRuleFilter[]): ProductTransferInput => ({
    fromTerritoryId: String(from),
    toTerritoryId: String(target),
    selection,
});
const submitted = async (target: number, filter: ProductRuleFilter = BRAND): Promise<number> => {
    const row = await f.productTransfers.create(f.ctx, {
        ...input(target, filter),
        reason: 'Rebalance',
    });
    await f.transfers.submit(f.ctx, Number(row.id));
    return Number(row.id);
};
const row = (id: number): Promise<TerritoryTransferRequest> =>
    f.dataSource.getRepository(TerritoryTransferRequest).findOneByOrFail({ id });

beforeAll(async () => {
    f = await createFixture('territories_product_transfer');
});

beforeEach(async () => {
    await f.reset();
    // Advisory locks are per database: a private channel id keeps the suites apart.
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 446700, false)`,
    );
    const make = async (name: string, head: string): Promise<number> =>
        Number((await f.territory(name, 'dept-1', 'b2b', head, 'product')).id);
    from = await make('from', '1');
    to = await make('to', '2');
    third = await make('third', '2');
    p = {
        boltA: await f.product('Bolt A', 10),
        boltB: await f.product('Bolt B', 10),
        nut: await f.product('Nut', 20),
        screw: await f.product('Screw', 30),
    };
    await f.dataSource.query(`UPDATE "product" SET "customFieldsExternalid" = 'p-' || id`);
    await include(from, { manufacturerIds: [10, 20] });
    await include(to, { manufacturerIds: [30] });
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('preview', () => {
    it('shows the day, the moved products and the customers of both sides', async () => {
        const only = await customer(from);
        await customer(from, to);
        await customer(to);
        const preview = await f.productTransfers.preview(f.ctx, input(to, BRAND));
        expect(preview.blockers).toEqual([]);
        expect(preview.effectiveDate).toBe(NEXT);
        expect(preview.products.map(x => x.name)).toEqual(['Bolt A', 'Bolt B']);
        expect(preview.customers).toMatchObject({
            fallbackCount: 1,
            fallbackWithoutPrimary: 1,
            movingCount: 1,
            gainingCount: 1,
        });
        expect(preview.customers.fallback[0].counterpartyId).toBe(String(only));
    });

    it('starts after the approved plan period and never earlier', async () => {
        f.state.planEnd = '2099-03-31';
        const preview = await f.productTransfers.preview(f.ctx, input(to, BRAND));
        expect(preview.effectiveDate).toBe('2099-04-01');
    });

    it('refuses what is not an exact move', async () => {
        const codes = async (target: number, filter: ProductRuleFilter): Promise<string[]> =>
            (await f.productTransfers.preview(f.ctx, input(target, filter))).blockers.map(
                b => b.code,
            );
        expect(await codes(to, { manufacturerIds: [99] })).toEqual(['nothing_to_move']);
        // The filter reaches beyond the source range: the target would gain a product nobody moved.
        expect(await codes(to, { manufacturerIds: [10, 40] })).toEqual([]);
        await f.product('Outside', 40);
        expect(await codes(to, { manufacturerIds: [10, 40] })).toEqual(['target_extra']);
        await f.productRules.set(
            f.ctx,
            third,
            [
                { exclude: false, filter: { manufacturerIds: [30] } },
                { exclude: true, filter: { productIds: [p.boltA] } },
            ],
            SINCE,
        );
        expect(await codes(third, BRAND)).toEqual(['target_excluded']);
    });

    it('refuses a move that would lose the end day of the source range', async () => {
        await f.productRules.set(f.ctx, from, [
            { exclude: false, filter: BRAND, validTo: '2099-06-01' },
        ]);
        const preview = await f.productTransfers.preview(f.ctx, input(to, BRAND));
        expect(preview.blockers).toEqual([{ code: 'target_extra', count: 2 }]);
        await expect(submitted(to)).rejects.toThrow(/target_extra/);
    });

    it('refuses a move into a temporary exclude of the target: nobody would hold the days', async () => {
        await f.productRules.set(f.ctx, to, [
            { exclude: false, filter: { manufacturerIds: [30] } },
            { exclude: false, filter: BRAND },
            { exclude: true, filter: { productIds: [p.boltA] }, validTo: '2099-06-01' },
        ]);
        const preview = await f.productTransfers.preview(f.ctx, input(to, BRAND));
        expect(preview.blockers).toEqual([{ code: 'target_excluded', count: 1 }]);
        await expect(submitted(to)).rejects.toThrow(/target_excluded/);
    });

    it('reports a customer who already holds the products in a third territory', async () => {
        await include(third, { productIds: [p.screw] });
        const other = await f.territory('fourth', 'dept-1', 'b2b', '2', 'product');
        await include(Number(other.id), BRAND);
        const both = await customer(to);
        await expect(f.members.add(f.ctx, Number(other.id), [both], SINCE)).resolves.toBeDefined();
        const preview = await f.productTransfers.preview(f.ctx, input(to, BRAND));
        expect(preview.blockers).toEqual([{ code: 'conflicts', count: 1 }]);
        expect(preview.conflicts[0].otherTerritoryName).toBe('fourth');
    });

    it('only product territories take part', async () => {
        const primary = Number((await f.territory('primary', 'dept-1', 'b2b')).id);
        await expect(f.productTransfers.preview(f.ctx, input(primary, BRAND))).rejects.toThrow(
            /product territories/,
        );
    });
});

describe('apply', () => {
    it('moves the range on both sides from the effective date, once', async () => {
        const only = await customer(from);
        const shared = await customer(from, to);
        const id = await submitted(to);
        expect(await covered(from, NEXT)).toEqual([p.boltA, p.boltB, p.nut]);
        await approve(id);
        expect(await statusOf(id)).toBe('approved');
        expect(await covered(from, NEXT)).toEqual([p.nut]);
        expect(await covered(to, NEXT)).toEqual([p.boltA, p.boltB, p.screw]);
        // Nothing changes inside the current period.
        expect(await covered(from, todayIso())).toEqual([p.boltA, p.boltB, p.nut]);
        expect(await covered(to, todayIso())).toEqual([p.screw]);
        expect(await holder(shared, p.boltA, NEXT)).toEqual([to]);
        expect(await holder(shared, p.boltA, todayIso())).toEqual([from]);
        expect(await holder(only, p.boltA, NEXT)).toEqual([]);
        expect(await approve(id)).toMatchObject({ applied: false });
    });

    it('a range moves back by closing the rules the first move added', async () => {
        await approve(await submitted(to));
        f.state.planEnd = '2099-03-31';
        const back = await f.productTransfers.create(f.ctx, {
            fromTerritoryId: String(to),
            toTerritoryId: String(from),
            selection: [BRAND],
            reason: 'Back',
        });
        await f.transfers.submit(f.ctx, Number(back.id));
        await approve(Number(back.id));
        expect(await statusOf(Number(back.id))).toBe('approved');
        expect(await covered(from, '2099-04-01')).toEqual([p.boltA, p.boltB, p.nut]);
        expect(await covered(to, '2099-04-01')).toEqual([p.screw]);
    });

    it('a late approval rolls the day forward', async () => {
        const id = await submitted(to);
        f.state.planEnd = '2099-06-30';
        await approve(id);
        expect((await row(id)).effectiveDate).toBe('2099-07-01');
    });

    it('fails without writing when the products changed since the request', async () => {
        const id = await submitted(to);
        const added = await f.product('Bolt C', 10);
        await f.productRules.set(f.ctx, from, [
            { exclude: false, filter: { manufacturerIds: [10, 20] } },
        ]);
        expect(await covered(from, NEXT)).toContain(added);
        await approve(id);
        expect(await statusOf(id)).toBe('failed');
        expect((await row(id)).statusReason).toMatch(/changed since/);
        expect(await covered(to, NEXT)).toEqual([p.screw]);
    });

    it('two racing results for the same products: one moves them, the other fails', async () => {
        await include(third, { productIds: [p.screw] });
        const cp = await customer(from);
        const first = await submitted(to);
        const second = await submitted(third);
        await Promise.all([approve(first), approve(second)]);
        expect([await statusOf(first), await statusOf(second)].sort()).toEqual([
            'approved',
            'failed',
        ]);
        const targets = [await covered(to, NEXT), await covered(third, NEXT)];
        expect(targets.filter(range => range.includes(p.boltA))).toHaveLength(1);
        expect(await covered(from, NEXT)).toEqual([p.nut]);
        expect(await holder(cp, p.boltA, NEXT)).toEqual([]);
    });
});
