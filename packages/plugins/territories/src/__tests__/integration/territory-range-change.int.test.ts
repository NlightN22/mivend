import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import type { ProductRuleInput } from '../../product/product-rule-types';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: what a product territory gained is decided by SQL over the slices, and read back by the primary territory's members.
let f: Fixture;
let primary: number;
let product: number;
let cp: number;
const OLD = new Date('2000-01-01');
const FUTURE = new Date('2999-01-01');
const END = '2999-12-31';

const include = (manufacturerId: number, validTo?: string): ProductRuleInput => ({
    exclude: false,
    filter: { manufacturerIds: [manufacturerId] },
    validTo: validTo ?? null,
});
const changeCount = async (): Promise<number> =>
    Number(
        (await f.dataSource.query(`SELECT count(*)::int AS n FROM "territory_range_change"`))[0].n,
    );

beforeAll(async () => {
    f = await createFixture('territories_range_change');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'North')`,
    );
    primary = Number((await f.territory('Primary', 'dept-1', 'b2b')).id);
    product = Number((await f.territory('Brand desk', 'dept-1', 'b2b', '1', 'product')).id);
    cp = Number((await f.counterparty(true, 'dept-1')).id);
    await f.product('Bolt M8', 10);
    await f.product('Nut M8', 20);
    await f.dataSource.query(`UPDATE "product" SET "customFieldsExternalid" = 'p-' || id`);
    await f.members.add(f.ctx, primary, [cp], '2026-01-01');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('range changes', () => {
    it('records nothing while the product territory holds no customer', async () => {
        await f.productRules.set(f.ctx, product, [include(10)], '2026-01-01');
        expect(await changeCount()).toBe(0);
    });

    it('records a customer added to a product territory and lists it for the primary territory', async () => {
        await f.productRules.set(f.ctx, product, [include(10)], '2026-01-01');
        await f.members.add(f.ctx, product, [cp], '2026-02-01');
        const listed = await f.rangeChanges.summaries(f.ctx, primary, OLD, END, []);
        expect(listed).toEqual([
            expect.objectContaining({
                productTerritoryId: product,
                effectiveFrom: '2026-02-01',
                customers: 1,
                products: 1,
            }),
        ]);
    });

    it('records a widened range but not a narrowed or an unchanged one', async () => {
        await f.members.add(f.ctx, product, [cp], '2026-01-01');
        await f.productRules.set(f.ctx, product, [include(10)], '2026-01-01');
        expect(await changeCount()).toBe(1);
        await f.productRules.set(f.ctx, product, [include(10)], '2026-01-01');
        expect(await changeCount()).toBe(1);
        await f.productRules.set(f.ctx, product, [include(10), include(20)], '2026-03-01');
        expect(await changeCount()).toBe(2);
        await f.productRules.set(f.ctx, product, [include(10)], '2026-04-01');
        expect(await changeCount()).toBe(2);
    });

    it('does not list a change for a primary territory without that customer, nor after it was acknowledged or before the plan', async () => {
        const other = Number((await f.counterparty(true, 'dept-1')).id);
        const lone = Number((await f.territory('Lone', 'dept-1', 'b2b')).id);
        await f.productRules.set(f.ctx, product, [include(10)], '2026-01-01');
        await f.members.add(f.ctx, product, [cp], '2026-02-01');
        expect(await f.rangeChanges.summaries(f.ctx, lone, OLD, END, [])).toEqual([]);
        expect(other).toBeGreaterThan(0);
        const [only] = await f.rangeChanges.summaries(f.ctx, primary, OLD, END, []);
        expect(await f.rangeChanges.summaries(f.ctx, primary, OLD, END, [only.uuid])).toEqual([]);
        expect(await f.rangeChanges.summaries(f.ctx, primary, FUTURE, END, [])).toEqual([]);
    });

    it('reads the moved pairs of a change as ERP ids', async () => {
        await f.productRules.set(f.ctx, product, [include(10)], '2026-01-01');
        await f.members.add(f.ctx, product, [cp], '2026-02-01');
        const [only] = await f.rangeChanges.summaries(f.ctx, primary, OLD, END, []);
        const pairs = await f.rangeChanges.movedPairs(f.ctx, primary, END, [only.uuid]);
        expect(pairs).toHaveLength(1);
        expect(await f.rangeChanges.movedPairs(f.ctx, primary, END, [])).toEqual([]);
    });

    it('a later widening lists and moves only its own product, not the earlier one', async () => {
        await f.members.add(f.ctx, product, [cp], '2026-01-01');
        await f.productRules.set(f.ctx, product, [include(10)], '2026-01-01');
        await f.productRules.set(f.ctx, product, [include(10), include(20)], '2026-03-01');
        const listed = await f.rangeChanges.summaries(f.ctx, primary, OLD, END, []);
        expect(listed.map(change => change.products)).toEqual([1, 1]);
        const second = listed[1];
        const pairs = await f.rangeChanges.movedPairs(f.ctx, primary, END, [second.uuid]);
        expect(pairs).toHaveLength(1);
        const first = await f.rangeChanges.movedPairs(f.ctx, primary, END, [listed[0].uuid]);
        expect(first).toHaveLength(1);
        expect(first[0].productErpId).not.toBe(pairs[0].productErpId);
    });
});
