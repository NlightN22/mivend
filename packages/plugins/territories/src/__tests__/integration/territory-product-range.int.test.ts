import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    dropTestSchema,
    PRODUCT_MANUFACTURER_COLUMN,
    type ProductRuleFilter,
    type ProductRuleInput,
} from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the rule filter, the date multiranges and the limits are evaluated in SQL.
let f: Fixture;
let territory: number;
let p: Record<string, number>;

const include = (filter: ProductRuleFilter, validTo?: string): ProductRuleInput => ({
    exclude: false,
    filter,
    validTo: validTo ?? null,
});
const exclude = (filter: ProductRuleFilter, validTo?: string): ProductRuleInput => ({
    exclude: true,
    filter,
    validTo: validTo ?? null,
});

const covered = async (day: string, territoryId = territory): Promise<string[]> => {
    const rows: Array<{ name: string }> = await f.dataSource.query(
        `SELECT pt."name" FROM "territory_product_range" r JOIN "product_translation" pt ON pt."baseId" = r."productId"
         WHERE r."territoryId" = $1 AND r."validFrom" <= $2::date AND (r."validTo" IS NULL OR r."validTo" > $2::date)
         ORDER BY pt."name"`,
        [territoryId, day],
    );
    return rows.map(row => row.name);
};
const count = async (table: string): Promise<number> =>
    Number((await f.dataSource.query(`SELECT count(*)::int AS n FROM "${table}"`))[0].n);

beforeAll(async () => {
    f = await createFixture('territories_product_range');
});

beforeEach(async () => {
    await f.reset();
    // Advisory locks are per database, not per schema: heavy writes under the default channel id 1 would block every other suite.
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 446000, false)`,
    );
    territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
    p = {
        boltA: await f.product('Bolt M8', 10),
        boltB: await f.product('BOLT m10', 10),
        nut: await f.product('Nut M8', 20),
        screw: await f.product('Screw'),
    };
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('product rule dimensions', () => {
    it('a brand rule covers the manufacturer products from the day on', async () => {
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ manufacturerIds: [10] })],
            '2026-01-01',
        );
        expect(await covered('2026-01-01')).toEqual(['BOLT m10', 'Bolt M8']);
        expect(await covered('2025-12-31')).toEqual([]);
    });

    it('a group rule covers the products of the collection', async () => {
        const collection = await f.collection([p.boltA, p.nut]);
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ collectionIds: [collection] })],
            '2026-01-01',
        );
        expect(await covered('2026-02-01')).toEqual(['Bolt M8', 'Nut M8']);
    });

    it('properties are ORed inside one property and ANDed between properties', async () => {
        const first = await f.facetValue([p.boltA, p.boltB, p.nut]);
        const second = await f.facetValue([p.boltB, p.nut]);
        const other = await f.facetValue([p.screw]);
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ properties: [[first], [second, other]] })],
            '2026-01-01',
        );
        expect(await covered('2026-02-01')).toEqual(['BOLT m10', 'Nut M8']);
    });

    it('a name part matches ignoring case, and the conditions of one rule are ANDed', async () => {
        await f.productRules.set(f.ctx, territory, [include({ namePart: 'bolt' })], '2026-01-01');
        expect(await covered('2026-02-01')).toEqual(['BOLT m10', 'Bolt M8']);
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ namePart: 'bolt', manufacturerIds: [20] })],
            '2026-03-01',
        );
        expect(await covered('2026-04-01')).toEqual([]);
        expect(await covered('2026-02-01')).toEqual(['BOLT m10', 'Bolt M8']);
    });

    it('an explicit product list covers exactly those products', async () => {
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ productIds: [p.screw, p.nut] })],
            '2026-01-01',
        );
        expect(await covered('2026-02-01')).toEqual(['Nut M8', 'Screw']);
    });
});

describe('exclusion rules and periods', () => {
    it('an excluding rule removes its products, for its own period only', async () => {
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ manufacturerIds: [10] }), exclude({ productIds: [p.boltA] }, '2026-03-01')],
            '2026-01-01',
        );
        expect(await covered('2026-02-01')).toEqual(['BOLT m10']);
        expect(await covered('2026-03-01')).toEqual(['BOLT m10', 'Bolt M8']);
    });

    it('a change closes the dropped rules only and keeps the periods before the day', async () => {
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ manufacturerIds: [10] }), exclude({ productIds: [p.boltB] })],
            '2026-01-01',
        );
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ manufacturerIds: [10] })],
            '2026-06-01',
        );
        expect(await covered('2026-02-01')).toEqual(['Bolt M8']);
        expect(await covered('2026-06-01')).toEqual(['BOLT m10', 'Bolt M8']);
        const current = await f.productRules.list(f.ctx, territory, false);
        expect(current).toHaveLength(1);
        const all = await f.productRules.list(f.ctx, territory, true);
        expect(all.map(rule => [rule.exclude, rule.validFrom, rule.validTo])).toEqual([
            [false, '2026-01-01', null],
            [true, '2026-01-01', '2026-06-01'],
        ]);
    });

    it('a rule set that ends in the past of the next change is void, not an error', async () => {
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ manufacturerIds: [10] })],
            '2026-06-01',
        );
        await f.productRules.set(
            f.ctx,
            territory,
            [include({ manufacturerIds: [20] })],
            '2026-03-01',
        );
        expect(await covered('2026-07-01')).toEqual(['Nut M8']);
        expect(await covered('2026-04-01')).toEqual(['Nut M8']);
    });
});

describe('preview and limits', () => {
    it('previews the counts and saves nothing', async () => {
        const preview = await f.productRules.preview(
            f.ctx,
            territory,
            [include({ manufacturerIds: [10] })],
            '2026-01-01',
        );
        expect(preview).toMatchObject({ effectiveProducts: 2, pairs: 0, conflictCount: 0 });
        expect(await count('territory_product_rule')).toBe(0);
        expect(await count('territory_product_range')).toBe(0);
        expect(await count('territory_counterparty_product')).toBe(0);
    });

    it('refuses the shape of a bad rule', async () => {
        const set = (rules: ProductRuleInput[]): Promise<unknown> =>
            f.productRules.set(f.ctx, territory, rules, '2026-01-01');
        await expect(set([include({ namePart: 'ab' })])).rejects.toThrow(/at least 3 characters/);
        await expect(set([include({})])).rejects.toThrow(/at least one condition/);
        await expect(
            set([include({ productIds: Array.from({ length: 501 }, (_, i) => i + 1) })]),
        ).rejects.toThrow(/501 products, at most 500/);
        await expect(
            set(Array.from({ length: 51 }, () => include({ manufacturerIds: [10] }))),
        ).rejects.toThrow(/51 rules, at most 50/);
        expect(await count('territory_product_rule')).toBe(0);
    });

    it('rules belong to product territories only', async () => {
        const primary = Number((await f.territory('p', 'dept-1', 'b2b')).id);
        await expect(
            f.productRules.set(f.ctx, primary, [include({ manufacturerIds: [10] })], '2026-01-01'),
        ).rejects.toThrow(/product territories only/);
    });

    it('refuses more effective products than the limit with the counted size and writes nothing', async () => {
        await f.dataSource.query(
            `WITH ins AS (INSERT INTO "product" ("${PRODUCT_MANUFACTURER_COLUMN}") SELECT NULL FROM generate_series(1, 10001) RETURNING id)
             INSERT INTO "product_translation" ("baseId", "name") SELECT id, 'bulk item ' || id FROM ins`,
        );
        const rules = [include({ namePart: 'bulk item' })];
        const preview = await f.productRules.preview(f.ctx, territory, rules, '2026-01-01');
        expect(preview).toMatchObject({ effectiveProducts: 10001, overProductsLimit: true });
        await expect(f.productRules.set(f.ctx, territory, rules, '2026-01-01')).rejects.toThrow(
            /10001 or more products, the limit is 10000/,
        );
        expect(await count('territory_product_rule')).toBe(0);
        expect(await count('territory_product_range')).toBe(0);
    });

    it('refuses more member x product pairs than the limit and writes nothing', async () => {
        await f.dataSource.query(
            `WITH ins AS (INSERT INTO "product" ("${PRODUCT_MANUFACTURER_COLUMN}") SELECT NULL FROM generate_series(1, 10000) RETURNING id)
             INSERT INTO "product_translation" ("baseId", "name") SELECT id, 'bulk item ' || id FROM ins`,
        );
        const ids: number[] = [];
        for (let i = 0; i < 51; i += 1) ids.push(Number((await f.counterparty(true)).id));
        await f.members.add(f.ctx, territory, ids, '2026-01-01');
        const rules = [include({ namePart: 'bulk item' })];
        const preview = await f.productRules.preview(f.ctx, territory, rules, '2026-01-01');
        expect(preview).toMatchObject({ effectiveProducts: 10000, overPairsLimit: true });
        await expect(f.productRules.set(f.ctx, territory, rules, '2026-01-01')).rejects.toThrow(
            /500001 or more counterparty-product pairs, the limit is 500000/,
        );
        expect(await count('territory_product_range')).toBe(0);
        expect(await count('territory_counterparty_product')).toBe(0);
    }, 120_000);

    it('does not count closed member history toward the pair limit', async () => {
        await f.dataSource.query(
            `WITH ins AS (INSERT INTO "product" ("${PRODUCT_MANUFACTURER_COLUMN}") SELECT NULL FROM generate_series(1, 10000) RETURNING id)
             INSERT INTO "product_translation" ("baseId", "name") SELECT id, 'bulk item ' || id FROM ins`,
        );
        const ids: number[] = [];
        for (let i = 0; i < 51; i += 1) ids.push(Number((await f.counterparty(true)).id));
        await f.members.add(f.ctx, territory, ids, '2020-01-01');
        await f.dataSource.query(`UPDATE "partner_territory_member" SET "validTo" = '2020-06-01'`);
        const rules = [include({ namePart: 'bulk item' })];
        const preview = await f.productRules.preview(f.ctx, territory, rules, '2020-01-01');
        expect(preview).toMatchObject({ effectiveProducts: 10000, overPairsLimit: false });
        await f.productRules.set(f.ctx, territory, rules, '2020-01-01');
        expect(await count('territory_counterparty_product')).toBe(510_000);
    }, 120_000);
});
