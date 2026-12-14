import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { namedGoods } from '../../rebate-agreement/rebate-goods-names';
import { ctx, startRebateHarness } from './rebate-agreement-harness';
import type { RebateHarness } from './rebate-agreement-harness';

// Real Postgres: the name lookups of the goods conditions.
let h: RebateHarness;

beforeAll(async () => {
    h = await startRebateHarness('external_rebate_goods_names');
    await h.dataSource.query(`
        CREATE TABLE manufacturer (id serial primary key, "externalId" varchar, name varchar);
        CREATE TABLE collection_translation (id serial primary key, slug varchar, name varchar, "languageCode" varchar);
        CREATE TABLE product (id serial primary key, "customFieldsExternalid" varchar);
        CREATE TABLE product_translation (id serial primary key, "baseId" int, name varchar, "languageCode" varchar);
        CREATE TABLE product_variant (id serial primary key, "productId" int, sku varchar, "deletedAt" timestamp);
        INSERT INTO manufacturer ("externalId", name) VALUES ('m1', 'Марка');
        INSERT INTO collection_translation (slug, name, "languageCode") VALUES ('cat-c1', 'Bolts', 'en'), ('cat-c1', 'Болты', 'ru');
        INSERT INTO product ("customFieldsExternalid") VALUES ('p1');
        INSERT INTO product_translation ("baseId", name, "languageCode") VALUES (1, 'Болт', 'ru');
        INSERT INTO product_variant ("productId", sku) VALUES (1, 'SKU-1');`);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('goods conditions by name', () => {
    it('names brands, categories and products, the Russian name first', async () => {
        const goods = await namedGoods(h.connection, ctx, {
            include: [{ manufacturerIds: ['m1', 'gone'], productCategoryIds: ['c1'] }],
            exclude: [{ productIds: ['p1'] }],
        });
        expect(goods).toEqual({
            include: [
                {
                    brands: [
                        { id: 'm1', name: 'Марка' },
                        { id: 'gone', name: 'Без названия' },
                    ],
                    categories: [{ id: 'c1', name: 'Болты' }],
                },
            ],
            exclude: [{ products: [{ id: 'p1', name: 'Болт', sku: 'SKU-1' }], productsTotal: 1 }],
        });
    });
});
