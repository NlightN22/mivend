import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';
import { ProductScopeService } from '@mivend/plugin-territories';

import { createCompositionFixture, PERIOD, type CompositionFixture } from './composition-fixture';
import { frozenPairs } from './composition-reads';

// Real Postgres: a plan frozen over a rule that pins a scope version keeps that version's rows, whatever happens to the scope later.
let f: CompositionFixture;
let scopes: ProductScopeService;
let territory: number;
let scope: string;

const brand = (id: number): { exclude: boolean; kind: 'brand'; ids: number[] }[] => [
    { exclude: false, kind: 'brand', ids: [id] },
];
const pin = (scopeVersion: number): Parameters<CompositionFixture['rules']['set']>[2] => [
    { exclude: false, filter: {}, productScopeUuid: scope, scopeVersion },
];
const setRules = (rules: Parameters<CompositionFixture['rules']['set']>[2]): Promise<unknown> =>
    f.dates.on(PERIOD.from, () => f.rules.set(f.ctx, territory, rules));
const frozenFilters = async (versionId: number): Promise<unknown[]> =>
    (
        await f.dataSource.query(
            `SELECT "filter" FROM "sales_plan_version_rule" WHERE "versionId" = $1 ORDER BY "id"`,
            [versionId],
        )
    ).map((row: { filter: unknown }) => row.filter);
const approve = async (versionId: number): Promise<void> => {
    await f.submit(versionId);
    await f.dataSource.query(
        `UPDATE "sales_plan_version" SET "status" = 'approved' WHERE "id" = $1`,
        [versionId],
    );
};

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_scope_pin');
    let n = 0;
    scopes = new ProductScopeService(f.connection, {
        next: async () => `003${String(++n).padStart(7, '0')}`,
    } as never);
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "product_scope_version", "product_scope" RESTART IDENTITY');
    [{ id: territory }] = await f.dataSource.query(
        `SELECT id FROM territory WHERE type = 'product'`,
    );
    scope = await scopes.create(f.ctx, 'Bolts');
    await scopes.saveDraft(f.ctx, scope, brand(10), null);
    await scopes.publish(f.ctx, scope, 1);
    await setRules(pin(1));
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('a plan frozen over a pinned scope rule', () => {
    it('freezes the rows of the pinned version, not an empty filter', async () => {
        const { versionId } = await f.createPlan();
        expect(await frozenPairs(f, versionId)).toEqual(['cp-1:p-bolt']);
        expect(await frozenFilters(versionId)).toEqual([{ manufacturerIds: [10] }]);
    });

    it('keeps its products and rows when the scope gets a newer version, a revision keeps the pin', async () => {
        const { planId, versionId } = await f.createPlan();
        await approve(versionId);
        await scopes.saveDraft(f.ctx, scope, brand(20), null);
        await scopes.publish(f.ctx, scope, 2);
        expect(await frozenPairs(f, versionId)).toEqual(['cp-1:p-bolt']);
        expect(await frozenFilters(versionId)).toEqual([{ manufacturerIds: [10] }]);
        const next = await f.plans.revise(f.ctx, planId, 'scope edited', '7');
        expect(await frozenPairs(f, next.id as number)).toEqual(['cp-1:p-bolt']);
        expect(await frozenFilters(next.id as number)).toEqual([{ manufacturerIds: [10] }]);
    });

    it('keeps the frozen version when the pin moves, the revision takes the new rows', async () => {
        const { planId, versionId } = await f.createPlan();
        await approve(versionId);
        await scopes.saveDraft(f.ctx, scope, brand(20), null);
        await scopes.publish(f.ctx, scope, 2);
        await setRules(pin(2));
        expect(await frozenPairs(f, versionId)).toEqual(['cp-1:p-bolt']);
        expect(await frozenFilters(versionId)).toEqual([{ manufacturerIds: [10] }]);
        const next = await f.plans.revise(f.ctx, planId, 'pin moved', '7');
        expect(await frozenPairs(f, next.id as number)).toEqual(['cp-1:p-nut']);
        expect(await frozenFilters(next.id as number)).toEqual([{ manufacturerIds: [20] }]);
    });

    it('keeps the frozen version when the rule is closed and the scope retired', async () => {
        const { versionId } = await f.createPlan();
        await approve(versionId);
        await setRules([]);
        await scopes.retire(f.ctx, scope);
        expect(await frozenPairs(f, versionId)).toEqual(['cp-1:p-bolt']);
        expect(await frozenFilters(versionId)).toEqual([{ manufacturerIds: [10] }]);
    });
});
