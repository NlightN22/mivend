import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    compileSelection,
    createTestConnection,
    dropTestSchema,
    PRODUCT_MANUFACTURER_COLUMN,
    type CompiledSelection,
    type ProductRuleFilter,
    type ProductRuleRow,
} from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: product rules compiled into analytics conditions in ERP ids, or ids where no condition is exact.
let f: Fixture;
const ids: Record<string, number> = {};

beforeAll(async () => {
    f = await createFixture('territories_selection_compile');
    await f.dataSource.query(
        `CREATE TABLE "collection_translation" ("id" serial PRIMARY KEY, "baseId" integer NOT NULL, "slug" varchar NOT NULL);
         CREATE TABLE "facet" ("id" serial PRIMARY KEY, "code" varchar NOT NULL);
         CREATE TABLE "facet_value" ("id" serial PRIMARY KEY, "facetId" integer NOT NULL, "code" varchar NOT NULL);
         CREATE TABLE "erp_property_value" ("id" serial PRIMARY KEY, "entityId" varchar NOT NULL, "propertyId" varchar, "name" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "memberIds" jsonb)`,
    );
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const one = async (sql: string, params: unknown[] = []): Promise<number> =>
    Number((await f.dataSource.query(sql, params))[0].id);

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        'TRUNCATE collection_translation, facet, facet_value, erp_property_value RESTART IDENTITY',
    );
    ids.brand = await one(`INSERT INTO manufacturer ("externalId") VALUES ('m-erp') RETURNING id`);
    for (const [name, owner] of [
        ['Oil 4L', 'e1'],
        ['Oil 20L', 'e2'],
        ['Grease', 'e3'],
    ]) {
        ids[name] = await f.product(name);
        await f.dataSource.query(`UPDATE product SET "customFieldsExternalid" = $1 WHERE id = $2`, [
            owner,
            ids[name],
        ]);
    }
    await f.dataSource.query(
        `INSERT INTO collection_translation ("baseId", slug) VALUES (1, 'cat-c-erp'), (2, 'manual')`,
    );
    await f.dataSource.query(`INSERT INTO facet (code) VALUES ('characteristic:Volume')`);
    ids.value = await one(
        `INSERT INTO facet_value ("facetId", code) VALUES (1, '4 l') RETURNING id`,
    );
    await f.dataSource.query(
        `INSERT INTO erp_property ("entityId", name) VALUES ('p-vol', 'Volume'), ('p-note', 'Note')`,
    );
    await f.dataSource.query(
        `INSERT INTO erp_property_value ("entityId", "propertyId", name, "memberIds")
         VALUES ('v4', 'p-vol', '4 l', NULL), ('multi', NULL, 'set', '["v4"]')`,
    );
});

const rule = (
    filter: ProductRuleFilter,
    exclude = false,
    validFrom = '2026-01-01',
    validTo: string | null = null,
): ProductRuleRow => ({ exclude, filter, validFrom, validTo });

const compile = (
    rules: ProductRuleRow[],
    from = '2026-03-01',
    to = '2026-04-01',
): Promise<CompiledSelection> =>
    compileSelection(createTestConnection(f.dataSource), f.ctx, rules, from, to);

const only = async (rules: ProductRuleRow[]) => {
    const result = await compile(rules);
    if (result.state !== 'OK') throw new Error(result.state);
    return result.periods[0];
};

describe('compileSelection', () => {
    it('sends brands, categories and properties as conditions in ERP ids', async () => {
        const period = await only([
            rule({ manufacturerIds: [ids.brand], collectionIds: [1] }),
            rule({ properties: [[ids.value]] }),
            rule({ productIds: [ids['Grease']] }, true),
        ]);
        expect(period.include).toEqual([
            { manufacturerIds: ['m-erp'], productCategoryIds: ['c-erp'] },
            { propertyFilters: [{ propertyId: 'p-vol', valueIds: ['multi', 'v4'] }] },
        ]);
        expect(period.exclude).toEqual([{ productIds: ['e3'] }]);
    });

    it('takes value ids of the chosen property only, falling back to product ids without them', async () => {
        await f.dataSource.query(`DELETE FROM erp_property_value`);
        await f.dataSource.query(
            `INSERT INTO erp_property_value ("entityId", "propertyId", name) VALUES ('foreign', 'p-note', '4 l')`,
        );
        await f.dataSource.query(`INSERT INTO product_facet_values_facet_value VALUES ($1, $2)`, [
            ids['Grease'],
            ids.value,
        ]);
        const missing = await only([rule({ properties: [[ids.value]] })]);
        expect(missing.include).toEqual([{ productIds: ['e3'] }]);
        await f.dataSource.query(
            `INSERT INTO erp_property_value ("entityId", "propertyId", name, "memberIds")
             VALUES ('own', 'p-vol', '4 l', NULL), ('multi-own', NULL, 'a', '["own"]'), ('multi-foreign', NULL, 'b', '["foreign"]')`,
        );
        const found = await only([rule({ properties: [[ids.value]] })]);
        expect(found.include).toEqual([
            { propertyFilters: [{ propertyId: 'p-vol', valueIds: ['multi-own', 'own'] }] },
        ]);
    });

    it('treats property names that differ only in surrounding spaces as one ambiguous facet', async () => {
        await f.dataSource.query(
            `INSERT INTO erp_property ("entityId", name) VALUES ('p-vol-2', E'Volume\t')`,
        );
        await f.dataSource.query(`INSERT INTO product_facet_values_facet_value VALUES ($1, $2)`, [
            ids['Grease'],
            ids.value,
        ]);
        const period = await only([rule({ properties: [[ids.value]] })]);
        expect(period.include).toEqual([{ productIds: ['e3'] }]);
    });

    it('keeps two entries of one property both required, the characteristics of one key staying ORed', async () => {
        const second = await one(
            `INSERT INTO facet_value ("facetId", code) VALUES (1, '20 l') RETURNING id`,
        );
        await f.dataSource.query(
            `INSERT INTO erp_property_value ("entityId", "propertyId", name) VALUES ('v20', 'p-vol', '20 l')`,
        );
        const both = rule({ properties: [[ids.value], [second]] });
        expect((await only([both])).include).toEqual([
            {
                propertyFilters: [
                    { propertyId: 'p-vol', valueIds: ['multi', 'v4'] },
                    { propertyId: 'p-vol', valueIds: ['v20'], andWithSameProperty: true },
                ],
            },
        ]);
        const typed = rule({
            properties: [[second]],
            characteristics: [
                { key: 'Volume', kind: 'number', min: 1 },
                { key: 'Volume', kind: 'number', max: 0 },
            ],
        });
        expect((await only([typed])).include).toEqual([
            {
                propertyFilters: [
                    { propertyId: 'p-vol', valueIds: ['v20'], andWithSameProperty: true },
                    { propertyId: 'p-vol', min: 1 },
                    { propertyId: 'p-vol', max: 0 },
                ],
            },
        ]);
    });

    it('sends typed conditions by the property id', async () => {
        const period = await only([
            rule({ characteristics: [{ key: 'Note', kind: 'text', contains: 'cold' }] }),
        ]);
        expect(period.include).toEqual([
            { propertyFilters: [{ propertyId: 'p-note', contains: 'cold' }] },
        ]);
    });

    it('falls back to product ids for a name part and for a collection that is no ERP category', async () => {
        const variant = await one(
            `INSERT INTO product_variant ("productId") VALUES ($1) RETURNING id`,
            [ids['Grease']],
        );
        await f.dataSource.query(
            `INSERT INTO collection_product_variants_product_variant VALUES (2, $1)`,
            [variant],
        );
        const period = await only([rule({ namePart: 'oil' }), rule({ collectionIds: [2] })]);
        expect(period.include).toEqual([{ productIds: ['e1', 'e2', 'e3'] }]);
    });

    it('uses ids when a property name is ambiguous or a text value is longer than analytics keeps', async () => {
        await f.dataSource.query(
            `INSERT INTO erp_property_typed_value ("ownerId", "propertyId", kind, "valueKey", "textValue")
             VALUES ('e2', 'p-note', 'text', 'k', $1)`,
            [`cold ${'x'.repeat(120)}`],
        );
        const long = await only([
            rule({ characteristics: [{ key: 'Note', kind: 'text', contains: 'cold' }] }),
        ]);
        expect(long.include).toEqual([{ productIds: ['e2'] }]);
        await f.dataSource.query(
            `INSERT INTO erp_property ("entityId", name) VALUES ('p-note-2', 'Note')`,
        );
        const twice = await only([
            rule({ characteristics: [{ key: 'Note', kind: 'text', contains: 'cold' }] }),
        ]);
        expect(twice.include).toEqual([{ productIds: ['e2'] }]);
    });

    it('never turns an include that selects nothing into an empty condition', async () => {
        expect(await compile([rule({ namePart: 'nothing like it' })])).toEqual({ state: 'EMPTY' });
        expect(await compile([rule({ manufacturerIds: [999] })])).toEqual({ state: 'EMPTY' });
        expect(await compile([rule({ manufacturerIds: [ids.brand] }, true)])).toEqual({
            state: 'EMPTY',
        });
    });

    it('cuts the period at rule dates and reports days without an include', async () => {
        const a = rule({ manufacturerIds: [ids.brand] }, false, '2026-01-01', '2026-04-01');
        const b = rule({ collectionIds: [1] }, false, '2026-04-01');
        const result = await compile([a, b], '2026-03-01', '2026-05-01');
        expect(result).toMatchObject({
            state: 'OK',
            periods: [
                { from: '2026-03-01', to: '2026-04-01', include: [{ manufacturerIds: ['m-erp'] }] },
                {
                    from: '2026-04-01',
                    to: '2026-05-01',
                    include: [{ productCategoryIds: ['c-erp'] }],
                },
            ],
        });
        expect(await compile([a], '2026-03-01', '2026-05-01')).toEqual({ state: 'EMPTY' });
    });

    it('turns compound rules into ids when they do not fit twenty conditions', async () => {
        const many = Array.from({ length: 21 }, () =>
            rule({ manufacturerIds: [ids.brand], productIds: [ids['Grease']] }),
        );
        await f.dataSource.query(`UPDATE product SET "${PRODUCT_MANUFACTURER_COLUMN}" = $1`, [
            ids.brand,
        ]);
        expect((await only(many)).include).toEqual([{ productIds: ['e3'] }]);
    });
});
