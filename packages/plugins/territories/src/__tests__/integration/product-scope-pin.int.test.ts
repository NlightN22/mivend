import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, type ProductRuleInput } from 'shared';

import type { ProductScopeRuleInput } from '../../product-scope/product-scope-types';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: a territory rule pins a published scope version; the rows come through one seam.
let f: Fixture;
let territory: number;
const DAY = '2026-01-01';

const brand = (id: number): ProductScopeRuleInput[] => [
    { exclude: false, kind: 'brand', ids: [id] },
];
const pin = (scopeUuid: string, scopeVersion: number): ProductRuleInput => ({
    exclude: false,
    filter: {},
    productScopeUuid: scopeUuid,
    scopeVersion,
});
const refusal = async (work: Promise<unknown>): Promise<string> => {
    try {
        await work;
    } catch (e) {
        return (e as { extensions?: { code?: string } }).extensions?.code ?? 'other';
    }
    return 'none';
};
const covered = async (territoryId = territory): Promise<string[]> =>
    (
        await f.dataSource.query(
            `SELECT pt."name" FROM "territory_product_range" r JOIN "product_translation" pt ON pt."baseId" = r."productId"
             WHERE r."territoryId" = $1 AND (r."validTo" IS NULL OR r."validTo" > now()::date) ORDER BY pt."name"`,
            [territoryId],
        )
    ).map((row: { name: string }) => row.name);
const publishedScope = async (rules: ProductScopeRuleInput[]): Promise<string> => {
    const uuid = await f.scopes.create(f.ctx, 'Scope');
    await f.scopes.saveDraft(f.ctx, uuid, rules, null);
    await f.scopes.publish(f.ctx, uuid, 1);
    return uuid;
};
const newVersion = async (
    uuid: string,
    rules: ProductScopeRuleInput[],
    version: number,
): Promise<void> => {
    await f.scopes.saveDraft(f.ctx, uuid, rules, null);
    await f.scopes.publish(f.ctx, uuid, version);
};

beforeAll(async () => {
    f = await createFixture('territories_scope_pin');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 447000, false)`,
    );
    territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
    await f.product('Bolt A', 10);
    await f.product('Bolt B', 10);
    await f.product('Nut', 20);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('pinning a scope version', () => {
    it('resolves the pinned version and a newer version never moves the consumer', async () => {
        const uuid = await publishedScope(brand(10));
        await f.productRules.set(f.ctx, territory, [pin(uuid, 1)], DAY);
        expect(await covered()).toEqual(['Bolt A', 'Bolt B']);
        await newVersion(uuid, brand(20), 2);
        await f.productRules.set(f.ctx, territory, [pin(uuid, 1)], '2026-02-01');
        expect(await covered()).toEqual(['Bolt A', 'Bolt B']);
        const [rule] = await f.productRules.list(f.ctx, territory, false);
        expect(rule).toMatchObject({ productScopeUuid: uuid, scopeVersion: 1, filter: {} });
        expect(await f.dataSource.query(`SELECT 1 FROM territory_product_rule`)).toHaveLength(1);
    });

    it('moving the pin closes the old row, opens a new one and rebuilds the range', async () => {
        const uuid = await publishedScope(brand(10));
        await f.productRules.set(f.ctx, territory, [pin(uuid, 1)], DAY);
        await newVersion(uuid, brand(20), 2);
        await f.productRules.set(f.ctx, territory, [pin(uuid, 2)], '2026-02-01');
        expect(await covered()).toEqual(['Nut']);
        const rows = await f.productRules.list(f.ctx, territory, true);
        expect(rows.map(r => [r.scopeVersion, r.validTo])).toEqual([
            [1, '2026-02-01'],
            [2, null],
        ]);
    });

    it('keeps an unchanged pin whose version has since been retired by a newer one', async () => {
        const uuid = await publishedScope(brand(10));
        await f.productRules.set(f.ctx, territory, [pin(uuid, 1)], DAY);
        await newVersion(uuid, brand(20), 2);
        await expect(
            f.productRules.set(f.ctx, territory, [pin(uuid, 1)], '2026-03-01'),
        ).resolves.toHaveLength(1);
    });

    it('refuses a draft, a retired version, an unknown scope and a retired scope as a new pin', async () => {
        const uuid = await publishedScope(brand(10));
        await newVersion(uuid, brand(20), 2);
        await f.scopes.saveDraft(f.ctx, uuid, brand(10), null);
        const set = (rule: ProductRuleInput): Promise<unknown> =>
            f.productRules.set(f.ctx, territory, [rule], DAY);
        expect(await refusal(set(pin(uuid, 3)))).toBe('PRODUCT_SCOPE_VERSION_NOT_PUBLISHED');
        expect(await refusal(set(pin(uuid, 1)))).toBe('PRODUCT_SCOPE_VERSION_NOT_PUBLISHED');
        expect(await refusal(set(pin(uuid, 9)))).toBe('PRODUCT_SCOPE_VERSION_NOT_PUBLISHED');
        expect(await refusal(set(pin('3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b', 1)))).toBe(
            'PRODUCT_SCOPE_NOT_FOUND',
        );
        await f.scopes.retire(f.ctx, uuid);
        expect(await refusal(set(pin(uuid, 2)))).toBe('PRODUCT_SCOPE_RETIRED');
        expect(await f.dataSource.query(`SELECT 1 FROM territory_product_rule`)).toHaveLength(0);
    });

    it('a rule is inline or pinned, never both', async () => {
        const uuid = await publishedScope(brand(10));
        const both = { ...pin(uuid, 1), filter: { manufacturerIds: [20] } };
        expect(await refusal(f.productRules.set(f.ctx, territory, [both], DAY))).toBe(
            'PRODUCT_RULE_SCOPE_CONFLICT',
        );
        expect(await refusal(f.productRules.preview(f.ctx, territory, [both], DAY))).toBe(
            'PRODUCT_RULE_SCOPE_CONFLICT',
        );
    });

    it('a pinned rule and an inline rule of the same range give the same products', async () => {
        const inline = Number((await f.territory('inline', 'dept-1', 'b2b', '1', 'product')).id);
        const sku = await f.product('Washer', 10);
        const rules: ProductScopeRuleInput[] = [
            { exclude: false, kind: 'brand', ids: [10] },
            { exclude: true, kind: 'sku', ids: [sku] },
        ];
        const uuid = await publishedScope(rules);
        await f.productRules.set(f.ctx, territory, [pin(uuid, 1)], DAY);
        await f.productRules.set(
            f.ctx,
            inline,
            [
                { exclude: false, filter: { manufacturerIds: [10] } },
                { exclude: true, filter: { productIds: [sku] } },
            ],
            DAY,
        );
        expect(await covered(territory)).toEqual(['Bolt A', 'Bolt B']);
        expect(await covered(inline)).toEqual(await covered(territory));
        const preview = await f.productRules.preview(f.ctx, territory, [pin(uuid, 1)], DAY);
        expect(preview.effectiveProducts).toBe(2);
    });
});

describe('retiring a referenced scope', () => {
    it('is refused with the number of rules while a rule uses it, allowed once they are closed', async () => {
        const uuid = await publishedScope(brand(10));
        await f.productRules.set(f.ctx, territory, [pin(uuid, 1)], DAY);
        const error = await f.scopes.retire(f.ctx, uuid).catch((e: unknown) => e);
        expect(error).toMatchObject({ extensions: { code: 'PRODUCT_SCOPE_IN_USE', count: 1 } });
        await f.productRules.set(f.ctx, territory, [], '2026-02-01');
        await expect(f.scopes.retire(f.ctx, uuid)).resolves.toBe(uuid);
    });

    it('a retire racing a new pin leaves either a retired scope or a pin, never both', async () => {
        for (let i = 0; i < 5; i++) {
            await f.dataSource.query(`TRUNCATE territory_product_rule, territory_product_range`);
            const uuid = await publishedScope(brand(10));
            const results = await Promise.allSettled([
                f.scopes.retire(f.ctx, uuid),
                f.productRules.set(f.ctx, territory, [pin(uuid, 1)], DAY),
            ]);
            const [{ status }] = await f.dataSource.query(
                `SELECT status FROM product_scope WHERE uuid = $1`,
                [uuid],
            );
            const [{ n }] = await f.dataSource.query(
                `SELECT count(*)::int AS n FROM territory_product_rule WHERE "productScopeUuid" = $1`,
                [uuid],
            );
            expect(status === 'retired' && n > 0).toBe(false);
            expect(results.filter(r => r.status === 'rejected')).toHaveLength(
                status === 'retired' ? 1 : 1,
            );
            expect(status === 'retired' || n === 1).toBe(true);
        }
    });
});

describe('rights', () => {
    it('a manager cannot pin a scope on a territory outside the own area', async () => {
        const foreign = Number((await f.territory('foreign', 'dept-1', 'b2b', '1', 'product')).id);
        f.state.scope = { kind: 'own', administratorId: '3' };
        const uuid = await publishedScope(brand(10));
        await expect(f.productRules.set(f.ctx, foreign, [pin(uuid, 1)], DAY)).rejects.toBeTruthy();
        expect(await f.dataSource.query(`SELECT 1 FROM territory_product_rule`)).toHaveLength(0);
    });
});
