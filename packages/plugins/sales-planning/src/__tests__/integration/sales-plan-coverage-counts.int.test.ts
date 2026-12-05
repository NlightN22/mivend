import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createCoverageFixture, TODAY, type CoverageFixture } from './coverage-fixture';

// Real Postgres: the summary serves the chip counters, and a page carries the same total as a count alone.
let c: CoverageFixture;
let product: number;

beforeAll(async () => {
    c = await createCoverageFixture('sales_plan_coverage_counts');
    await c.f.reset();
    await c.f.setBrand(10, '2026-01-01');
    product = await c.productTerritory();
    await c.approvePlan(c.f.primary);
    await c.approvePlan(product);
    await c.f.addMember(2, c.f.ctx, TODAY);
});

afterAll(async () => {
    await c.f.dataSource.destroy();
    await dropTestSchema(c.f.schema);
});

describe.each(['primary', 'product'])('coverage counters of %s territories', type => {
    it('match the totals of the list under each chip filter', async () => {
        const summary = await c.coverage.summary(c.f.ctx, type);
        const total = async (filter?: Record<string, unknown>): Promise<number> =>
            (await c.coverage.territories(c.f.ctx, type, { filter: filter as never })).totalItems;
        expect(summary.territoriesOutside).toBe(1);
        expect([
            summary.territories,
            summary.noPlan + summary.cancelled,
            summary.withoutAssignee,
            summary.territoriesOutside,
        ]).toEqual([
            await total(),
            await total({ planState: { in: ['noPlan', 'cancelled'] } }),
            await total({ assignee: { eq: 'none' }, members: { gt: 0 } }),
            await total({ outsideCustomers: { gt: 0 } }),
        ]);
    });

    it('gives the same total with a page, past its end and as a count alone', async () => {
        for (const list of ['territories', 'customers'] as const) {
            const read = (take: number, skip: number) =>
                c.coverage[list](c.f.ctx, type, { take, skip });
            const [counted, page, past] = [await read(0, 0), await read(1, 0), await read(1, 50)];
            expect([page.totalItems, past.totalItems]).toEqual([
                counted.totalItems,
                counted.totalItems,
            ]);
            expect([page.items.length, past.items.length]).toEqual([1, 0]);
            expect(page.items[0]).not.toHaveProperty('pcTotal');
        }
    });
});

describe('product drill-down totals', () => {
    it('keeps the total past the end and for a search without matches', async () => {
        const [row] = (await c.coverage.customers(c.f.ctx, 'product', {})).items;
        const args = { territoryId: product, counterpartyId: Number(row.counterpartyId) };
        const past = await c.products.products(c.f.ctx, { ...args, skip: 10 });
        expect([past.items.length, past.totalItems]).toEqual([0, 1]);
        expect((await c.products.products(c.f.ctx, { ...args, search: 'zzz' })).totalItems).toBe(0);
    });
});
