import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: ended history of a territory range is free against the products limit.
let f: Fixture;
let territory: number;
let bolt: number;

const rules = (): Parameters<Fixture['productRules']['set']>[2] => [
    { exclude: false, validTo: null, filter: { productIds: [bolt] } },
];

beforeAll(async () => {
    f = await createFixture('territories_product_ended_limit');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(`INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'N')`);
    territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
    bolt = await f.product('Bolt M8');
    await f.productRules.set(f.ctx, territory, rules(), '2026-01-01');
    await f.dataSource.query(
        `INSERT INTO territory_product_range ("territoryId", "productId", "validFrom", "validTo")
         SELECT $1, 100000 + n, '2025-01-01', '2025-02-01' FROM generate_series(1, 10000) n`,
        [territory],
    );
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('products limit of a territory range with ended history', () => {
    it('records no over limit violation', async () => {
        await f.detection.detect(f.ctx, territory);
        expect(await f.dataSource.query(`SELECT type FROM territory_product_violation`)).toEqual(
            [],
        );
    });

    it('previews and saves the rules', async () => {
        expect(await f.productRules.preview(f.ctx, territory, rules())).toMatchObject({
            effectiveProducts: 1,
            overProductsLimit: false,
        });
        await expect(f.productRules.set(f.ctx, territory, rules())).resolves.toHaveLength(1);
    });
});
