import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, type ProductRuleInput } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the exclusion constraint, the channel lock and the readable conflict are decided in SQL.
let f: Fixture;
let a: number;
let b: number;
let cp: number;
let brand10: number;
let brand20: number;

const include = (manufacturerId: number, validTo?: string): ProductRuleInput => ({
    exclude: false,
    filter: { manufacturerIds: [manufacturerId] },
    validTo: validTo ?? null,
});
const sliceCount = async (territoryId?: number): Promise<number> =>
    Number(
        (
            await f.dataSource.query(
                `SELECT count(*)::int AS n FROM "territory_counterparty_product" WHERE $1::int IS NULL OR "territoryId" = $1`,
                [territoryId ?? null],
            )
        )[0].n,
    );

beforeAll(async () => {
    f = await createFixture('territories_product_overlap');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'North')`,
    );
    a = Number((await f.territory('Territory A', 'dept-1', 'b2b', '1', 'product')).id);
    b = Number((await f.territory('Territory B', 'dept-1', 'b2b', '1', 'product')).id);
    cp = Number((await f.counterparty(true, 'dept-1')).id);
    brand10 = 10;
    brand20 = 20;
    await f.product('Bolt M8', brand10);
    await f.product('Nut M8', brand20);
    await f.product('Bolt M10', brand10);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('product territories and the primary rule', () => {
    it('product members do not count as the primary territory and do not block it', async () => {
        const primary = Number((await f.territory('Primary', 'dept-1', 'b2b')).id);
        await f.watch('grp-1', 'b2b');
        const channel = Number((await f.channel('b2b')).id);
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        expect((await f.coverage.withoutTerritory(f.ctx, channel, {})).totalItems).toBe(1);
        await f.members.add(f.ctx, primary, [cp], '2026-01-01');
        expect((await f.coverage.withoutTerritory(f.ctx, channel, {})).totalItems).toBe(0);
        const cards = await f.coverage.cards(f.ctx);
        expect(cards[0]).toMatchObject({ total: 1, withTerritory: 1 });
    });

    it('still allows one primary territory per counterparty and channel', async () => {
        const first = Number((await f.territory('P1', 'dept-1', 'b2b')).id);
        const second = Number((await f.territory('P2', 'dept-1', 'b2b')).id);
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await f.members.add(f.ctx, first, [cp], '2026-01-01');
        await expect(f.members.add(f.ctx, second, [cp], '2026-01-01')).rejects.toThrow(
            /already in a territory of this channel/,
        );
    });

    it('a product member is not added twice to its own territory', async () => {
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await expect(f.members.add(f.ctx, a, [cp], '2026-02-01')).rejects.toThrow(
            /already in this territory/,
        );
    });

    it('closes an active product member without a transfer', async () => {
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await f.members.close(f.ctx, a, [cp], '2026-02-01');
        const rows = await f.dataSource.query(
            `SELECT "validTo"::text AS "validTo" FROM "partner_territory_member"`,
        );
        expect(rows[0].validTo).toBe('2026-02-01');
    });

    it('does not transfer product territories', async () => {
        const primary = Number((await f.territory('Primary', 'dept-1', 'b2b')).id);
        await expect(f.transfers.preview(f.ctx, a, primary)).rejects.toThrow(/Only primary/);
        await expect(f.transfers.preview(f.ctx, primary, a)).rejects.toThrow(/Only primary/);
    });
});

describe('product overlap', () => {
    it('allows two product territories of one counterparty with disjoint ranges', async () => {
        await f.productRules.set(f.ctx, a, [include(brand10)], '2026-01-01');
        await f.productRules.set(f.ctx, b, [include(brand20)], '2026-01-01');
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await f.members.add(f.ctx, b, [cp], '2026-01-01');
        expect(await sliceCount(a)).toBe(2);
        expect(await sliceCount(b)).toBe(1);
        expect((await f.slices.currentConflicts(f.ctx, a)).total).toBe(0);
    });

    it('allows the same products in different periods', async () => {
        await f.productRules.set(f.ctx, a, [include(brand10, '2026-03-01')], '2026-01-01');
        await f.productRules.set(f.ctx, b, [include(brand10)], '2026-03-01');
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await f.members.add(f.ctx, b, [cp], '2026-01-01');
        expect(await sliceCount()).toBe(4);
    });

    it('rejects a member add that overlaps and names the counterparty, the products, the territory and the period', async () => {
        await f.productRules.set(f.ctx, a, [include(brand10)], '2026-01-01');
        await f.productRules.set(f.ctx, b, [include(brand10)], '2026-01-01');
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        const error = await f.members.add(f.ctx, b, [cp], '2026-02-01').catch(e => e);
        expect(String(error.message)).toMatch(
            /Product overlap: (partner \d+ "[^"]*" \()?counterparty cp-\d+\)?: 2 product\(s\) already in territory "Territory A" \(2026-02-01 - open end\)/,
        );
        expect(await sliceCount(b)).toBe(0);
        const members = await f.dataSource.query(
            `SELECT 1 FROM "partner_territory_member" WHERE "territoryId" = $1`,
            [b],
        );
        expect(members).toHaveLength(0);
    });

    it('rejects a rule change that overlaps and leaves the territory as it was', async () => {
        await f.productRules.set(f.ctx, a, [include(brand10)], '2026-01-01');
        await f.productRules.set(f.ctx, b, [include(brand20)], '2026-01-01');
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await f.members.add(f.ctx, b, [cp], '2026-01-01');
        const rules = [include(brand10)];
        const preview = await f.productRules.preview(f.ctx, b, rules, '2026-02-01');
        expect(preview.conflictCount).toBe(1);
        expect(preview.conflicts[0]).toMatchObject({
            otherTerritoryName: 'Territory A',
            products: 2,
        });
        await expect(f.productRules.set(f.ctx, b, rules, '2026-02-01')).rejects.toThrow(
            /Product overlap: (partner \d+ "[^"]*" \()?counterparty cp-\d+\)?: 2 product\(s\) already in territory "Territory A"/,
        );
        expect(await sliceCount(b)).toBe(1);
        expect(await f.productRules.list(f.ctx, b, true)).toHaveLength(1);
    });

    it('frees the products when the member leaves, from that day', async () => {
        await f.productRules.set(f.ctx, a, [include(brand10)], '2026-01-01');
        await f.productRules.set(f.ctx, b, [include(brand10)], '2026-01-01');
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await f.members.close(f.ctx, a, [cp], '2026-03-01');
        await expect(f.members.add(f.ctx, b, [cp], '2026-02-01')).rejects.toThrow(
            /Product overlap/,
        );
        await f.members.add(f.ctx, b, [cp], '2026-03-01');
        expect(await sliceCount(a)).toBe(2);
        expect(await sliceCount(b)).toBe(2);
    });

    it('the database constraint rejects an overlap that bypasses the service', async () => {
        const insert = (from: string, to: string | null, channel = 1): Promise<unknown> =>
            f.dataSource.query(
                `INSERT INTO "territory_counterparty_product" ("counterpartyId", "channelId", "productId", "territoryId", "validFrom", "validTo")
                 VALUES (1, $3, 1, $4, $1, $2)`,
                [from, to, channel, a],
            );
        await insert('2026-01-01', '2026-03-01');
        await expect(insert('2026-02-01', null)).rejects.toMatchObject({ code: '23P01' });
        await insert('2026-03-01', null);
        await insert('2026-02-01', null, 2);
    });

    it('lets exactly one of two concurrent writers take the same product', async () => {
        await f.productRules.set(f.ctx, a, [include(brand10)], '2026-01-01');
        await f.productRules.set(f.ctx, b, [include(brand10)], '2026-01-01');
        const results = await Promise.allSettled([
            f.members.add(f.ctx, a, [cp], '2026-01-01'),
            f.members.add(f.ctx, b, [cp], '2026-01-01'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const failure = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
        expect(String(failure.reason)).toMatch(/Product overlap/);
        expect(await sliceCount()).toBe(2);
        const members = await f.dataSource.query(`SELECT 1 FROM "partner_territory_member"`);
        expect(members).toHaveLength(1);
    });

    it('lets exactly one of a concurrent member add and a rule change take the same product', async () => {
        await f.productRules.set(f.ctx, a, [include(brand10)], '2026-01-01');
        await f.productRules.set(f.ctx, b, [include(brand20)], '2026-01-01');
        await f.members.add(f.ctx, a, [cp], '2026-01-01');
        await f.members.add(f.ctx, b, [cp], '2026-01-01');
        const second = await f.counterparty(true, 'dept-1');
        const results = await Promise.allSettled([
            f.members.add(f.ctx, a, [Number(second.id)], '2026-01-01'),
            f.productRules.set(f.ctx, b, [include(brand10)], '2026-02-01'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
        const overlaps = await f.dataSource.query(
            `SELECT 1 FROM "territory_counterparty_product" x JOIN "territory_counterparty_product" y
               ON x."counterpartyId" = y."counterpartyId" AND x."productId" = y."productId" AND x.id < y.id
              AND daterange(x."validFrom", x."validTo") && daterange(y."validFrom", y."validTo")`,
        );
        expect(overlaps).toHaveLength(0);
    });
});
