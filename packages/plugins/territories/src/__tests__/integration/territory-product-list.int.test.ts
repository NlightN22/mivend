import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: the draft product list and the brand lookup read the product and manufacturer tables.
let f: Fixture;
let territory: number;

beforeAll(async () => {
    f = await createFixture('territories_product_list');
});

beforeEach(async () => {
    await f.reset();
    territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
    await f.dataSource.query(
        `INSERT INTO "manufacturer" ("externalId", "name", "isActive") VALUES ('m1', 'Maker One', true), ('m2', NULL, true), ('m3', 'Maker Old', false)`,
    );
    await f.product('Bolt M8', 1);
    await f.product('Bolt M10', 1);
    await f.product('Nut M8', 2);
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const draft = [{ exclude: false, filter: { manufacturerIds: [1] }, validTo: null }];

describe('previewTerritoryProductList', () => {
    it('lists the products of the draft rules with the brand name and nothing saved', async () => {
        const page = await f.productRules.previewList(f.ctx, territory, draft, {
            validFrom: '2026-01-01',
        });
        expect(page.totalItems).toBe(2);
        expect(page.items.map(i => [i.name, i.brandName])).toEqual([
            ['Bolt M10', 'Maker One'],
            ['Bolt M8', 'Maker One'],
        ]);
        expect(await f.productRules.list(f.ctx, territory, true)).toEqual([]);
    });

    it('searches by name, pages and refuses a short search', async () => {
        const hit = await f.productRules.previewList(f.ctx, territory, draft, { search: 'm10' });
        expect(hit.items.map(i => i.name)).toEqual(['Bolt M10']);
        const second = await f.productRules.previewList(f.ctx, territory, draft, {
            skip: 1,
            take: 1,
        });
        expect(second.items).toHaveLength(1);
        expect(second.totalItems).toBe(2);
        await expect(
            f.productRules.previewList(f.ctx, territory, draft, { search: 'bo' }),
        ).rejects.toThrow(/at least 3/);
    });
});

describe('manufacturers lookup', () => {
    it('resolves ids including inactive brands and falls back to the ERP id for a missing name', async () => {
        const rows = await f.brands.list(f.ctx, { ids: ['1', '2', '3'] });
        expect(rows.map(r => r.name)).toEqual(['m2', 'Maker Old', 'Maker One']);
    });

    it('searches active brands only and caps the page', async () => {
        expect((await f.brands.list(f.ctx, { search: 'maker' })).map(r => r.name)).toEqual([
            'Maker One',
        ]);
        expect(await f.brands.list(f.ctx, { take: 1 })).toHaveLength(1);
        expect(await f.brands.list(f.ctx, { ids: [] })).toEqual([]);
    });
});
