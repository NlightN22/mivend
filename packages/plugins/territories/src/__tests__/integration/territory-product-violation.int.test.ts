import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, PRODUCT_MANUFACTURER_COLUMN, type ProductRuleInput } from 'shared';

import { createFixture, type Fixture } from './fixture';

// Real Postgres: drift is measured in SQL, one open row per dedupe key is a partial unique index.
let f: Fixture;
let a: number;
let b: number;
let cp1: number;
let cp2: number;
let bolt: number;
let nut: number;

const brand = (manufacturerId: number): ProductRuleInput => ({
    exclude: false,
    filter: { manufacturerIds: [manufacturerId] },
    validTo: null,
});
const rows = (sql: string, params: unknown[] = []): Promise<Array<Record<string, unknown>>> =>
    f.dataSource.query(sql, params);
const openKeys = async (): Promise<string[]> =>
    (
        await rows(
            `SELECT "dedupeKey" FROM territory_product_violation WHERE status = 'open' ORDER BY "dedupeKey"`,
        )
    ).map(r => String(r.dedupeKey));
const snapshot = async (): Promise<string> =>
    JSON.stringify([
        await rows(`SELECT * FROM territory_product_range ORDER BY id`),
        await rows(`SELECT * FROM territory_counterparty_product ORDER BY id`),
    ]);
const reclassifyNutToBrand10 = (): Promise<unknown> =>
    f.dataSource.query(`UPDATE product SET "${PRODUCT_MANUFACTURER_COLUMN}" = 10 WHERE id = $1`, [
        nut,
    ]);

beforeAll(async () => {
    f = await createFixture('territories_product_violation');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(`INSERT INTO "department" ("erpId", "name") VALUES ('dept-1', 'N')`);
    a = Number((await f.territory('Territory A', 'dept-1', 'b2b', '1', 'product')).id);
    b = Number((await f.territory('Territory B', 'dept-1', 'b2b', '1', 'product')).id);
    cp1 = Number((await f.counterparty(true, 'dept-1')).id);
    cp2 = Number((await f.counterparty(true, 'dept-1')).id);
    bolt = await f.product('Bolt M8', 10);
    nut = await f.product('Nut M8', 20);
    await f.product('Bolt M10', 10);
    await f.members.add(f.ctx, a, [cp1, cp2], '2026-01-01');
    await f.members.add(f.ctx, b, [cp1], '2026-01-01');
    await f.productRules.set(f.ctx, a, [brand(10)], '2026-01-01');
    await f.productRules.set(f.ctx, b, [brand(20)], '2026-01-01');
    f.state.departments.set('2', 'dept-1');
    await f.write.setAssignee(f.ctx, b, '2', '2026-01-01');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('product coverage violations', () => {
    it('records nothing while the classification matches the range', async () => {
        const result = await f.detection.runAll(f.ctx);
        expect(result).toEqual({ opened: 0, resolved: 0 });
        expect(f.sent).toEqual([]);
    });

    it('a reclassification records overlap, gain and lost violations without touching the range', async () => {
        const before = await snapshot();
        await reclassifyNutToBrand10();
        const result = await f.detection.runAll(f.ctx);
        expect(result.opened).toBe(3);
        expect(await openKeys()).toEqual([`gain:${a}`, `lost:${b}`, `overlap:${a}:${b}`]);
        expect(await snapshot()).toBe(before);
        const list = await f.violations.list(f.ctx, { take: 10 });
        expect(list.totalItems).toBe(3);
        const overlap = list.items.find(v => v.type === 'overlap');
        expect(overlap).toMatchObject({
            territoryName: 'Territory A',
            otherTerritoryName: 'Territory B',
            counterpartyId: String(cp1),
            productCount: 1,
            status: 'open',
        });
    });

    it('repeated runs update the one open row and send no second notification', async () => {
        await reclassifyNutToBrand10();
        await f.detection.runAll(f.ctx);
        const sentOnce = f.sent.length;
        expect(sentOnce).toBeGreaterThan(0);
        expect(new Set(f.sent.map(s => s.sourceType))).toEqual(
            new Set(['territory.product-violation']),
        );
        await f.detection.runAll(f.ctx);
        await f.detection.detect(f.ctx, a);
        expect(f.sent.length).toBe(sentOnce);
        expect(
            Number((await rows(`SELECT count(*)::int AS n FROM territory_product_violation`))[0].n),
        ).toBe(3);
    });

    it('notifies the heads and the current assignees of the territories involved', async () => {
        await reclassifyNutToBrand10();
        await f.detection.detect(f.ctx, a);
        expect(f.sent.map(s => s.recipientId).sort()).toEqual(['1', '2']);
        f.sent.length = 0;
        await f.detection.detect(f.ctx, b);
        expect(f.sent.map(s => s.recipientId).sort()).toEqual(['1', '2']);
    });

    it('resolves a violation once the owners restore consistency, and the drift check agrees', async () => {
        await reclassifyNutToBrand10();
        await f.detection.runAll(f.ctx);
        await f.productRules.set(f.ctx, b, [brand(20)], '2026-02-01');
        expect((await f.detection.runAll(f.ctx)).resolved).toBe(2);
        expect(await openKeys()).toEqual([`gain:${a}`]);
        await f.productRules.set(f.ctx, a, [brand(10)], '2026-02-01');
        expect((await f.detection.runAll(f.ctx)).resolved).toBe(1);
        expect(await openKeys()).toEqual([]);
        const [resolved] = await rows(
            `SELECT "resolvedAt" FROM territory_product_violation WHERE "dedupeKey" = $1`,
            [`lost:${b}`],
        );
        expect(resolved.resolvedAt).not.toBeNull();
    });

    it('a product that disappears from the catalogue is a lost violation', async () => {
        await f.dataSource.query(`UPDATE product SET "deletedAt" = now() WHERE id = $1`, [bolt]);
        await f.detection.detect(f.ctx, a);
        expect(await openKeys()).toEqual([`lost:${a}`]);
    });

    it('a fresh set over a limit is an over_limit violation and never written', async () => {
        const c = Number((await f.territory('Territory C', 'dept-1', 'b2b', '1', 'product')).id);
        await f.productRules.set(f.ctx, c, [brand(99)], '2026-01-01');
        await f.dataSource.query(
            `INSERT INTO product ("${PRODUCT_MANUFACTURER_COLUMN}") SELECT 99 FROM generate_series(1, 10001)`,
        );
        const before = await snapshot();
        await f.detection.detect(f.ctx, c);
        expect(await openKeys()).toEqual([`over_limit:${c}`]);
        expect(await snapshot()).toBe(before);
    });

    it('an inactive territory has its violations resolved and a primary one is ignored', async () => {
        await reclassifyNutToBrand10();
        await f.detection.detect(f.ctx, b);
        await f.dataSource.query(`UPDATE territory SET status = 'inactive' WHERE id = $1`, [b]);
        await f.detection.detect(f.ctx, b);
        expect(await openKeys()).toEqual([]);
        const primary = Number((await f.territory('Primary', 'dept-1', 'b2b')).id);
        expect(await f.detection.detect(f.ctx, primary)).toEqual({ opened: 0, resolved: 0 });
    });
});

describe('scope', () => {
    beforeEach(async () => {
        await reclassifyNutToBrand10();
        await f.detection.runAll(f.ctx);
    });

    it('a head sees the violations of the own team and another team sees none', async () => {
        f.state.scope = { kind: 'department', administratorId: '1' };
        f.state.teams.set('1', ['1']);
        expect((await f.violations.list(f.ctx, {})).totalItems).toBe(3);
        expect(await f.productCoverage.summary(f.ctx)).toMatchObject({ openLost: 1, openGain: 1 });
        f.state.scope = { kind: 'department', administratorId: '9' };
        f.state.teams.set('9', ['9']);
        expect((await f.violations.list(f.ctx, {})).totalItems).toBe(0);
        expect((await f.productCoverage.summary(f.ctx)).openLost).toBe(0);
    });

    it('an assignee sees the violations of a territory they serve, filters and pages apply', async () => {
        f.state.scope = { kind: 'own', administratorId: '2' };
        const all = await f.violations.list(f.ctx, {});
        expect(all.totalItems).toBe(2);
        const lost = await f.violations.list(f.ctx, { filter: { type: { eq: 'lost' } } });
        expect(lost.items.map(v => v.type)).toEqual(['lost']);
        const page = await f.violations.list(f.ctx, { take: 1, skip: 1 });
        expect(page.items).toHaveLength(1);
        expect(page.totalItems).toBe(2);
        f.state.scope = { kind: 'own', administratorId: '3' };
        expect((await f.violations.list(f.ctx, {})).totalItems).toBe(0);
    });
});

describe('coverage KPIs', () => {
    it('counts pairs with one responsible territory, counterparties without a primary included', async () => {
        const primary = Number((await f.territory('Primary', 'dept-1', 'b2b')).id);
        await f.watch('grp-1', 'b2b');
        await f.counterparty(true, 'dept-1');
        await f.members.add(f.ctx, primary, [cp1], '2026-01-01');
        await f.dataSource.query(`INSERT INTO product ("enabled") VALUES (false)`);
        const kpi = await f.productCoverage.summary(f.ctx);
        expect(kpi).toMatchObject({
            productTerritories: 2,
            controlledCounterparties: 3,
            activeProducts: 3,
            pairs: 9,
            openOverlap: 0,
            openLost: 0,
            openOverLimit: 0,
        });
        expect(kpi.pairsWithOneTerritory).toBe(5);
        expect(kpi.pairsWithoutTerritory).toBe(4);
        expect(kpi.coverageShare).toBeCloseTo(5 / 9);
    });

    it('a manager scope sees no control numbers and the numbers follow a vanished product', async () => {
        await f.watch('grp-1', 'b2b');
        await f.dataSource.query(`UPDATE product SET "deletedAt" = now() WHERE id = $1`, [bolt]);
        await f.detection.detect(f.ctx, a);
        const kpi = await f.productCoverage.summary(f.ctx);
        expect(kpi).toMatchObject({ activeProducts: 2, pairs: 4, openLost: 1 });
        f.state.scope = { kind: 'own', administratorId: '2' };
        expect(await f.productCoverage.summary(f.ctx)).toMatchObject({
            controlledCounterparties: 0,
            pairs: 0,
            coverageShare: null,
        });
    });
});

describe('concurrent writers', () => {
    it('two detection runs leave one open row per key and one notification set', async () => {
        await reclassifyNutToBrand10();
        await Promise.all([f.detection.detect(f.ctx, a), f.detection.detect(f.ctx, a)]);
        expect(await openKeys()).toEqual([`gain:${a}`, `overlap:${a}:${b}`]);
        expect(f.sent).toHaveLength(2);
    });

    it('a detection run racing a rule edit never duplicates an open row', async () => {
        await reclassifyNutToBrand10();
        await Promise.all([
            f.detection.detect(f.ctx, b),
            f.detection.detect(f.ctx, a),
            f.productRules.set(f.ctx, b, [brand(20)], '2026-03-01'),
            f.detection.detect(f.ctx, b),
        ]);
        const keys = await openKeys();
        expect(new Set(keys).size).toBe(keys.length);
        await f.productRules.set(f.ctx, a, [brand(10)], '2026-03-01');
        await f.detection.runAll(f.ctx);
        expect(await openKeys()).toEqual([]);
    });
});
