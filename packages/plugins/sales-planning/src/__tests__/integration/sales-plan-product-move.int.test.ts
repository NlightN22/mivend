import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Territory } from '@mivend/plugin-territories';
import { dropTestSchema } from 'shared';

import { createCompositionFixture, type CompositionFixture } from './composition-fixture';
import { customerFact, period, SOLD_PER_DAY, today } from './fact-ledger';

// Real Postgres, real territory writers, the real fact: a product range moved or widened today counts every sale once.
let f: CompositionFixture;
let source: number;
let target: number;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_product_move');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(`UPDATE "sales_plan_metric" SET "factSource" = 'turnover'`);
    // The fixture dates the first range far ahead; this one has held since the memberships began.
    await f.setBrand(10, '2026-01-01');
    const [{ id }] = await f.dataSource.query(`SELECT id FROM territory WHERE type = 'product'`);
    source = Number(id);
    const saved = await f.dataSource.getRepository(Territory).save(
        new Territory({
            name: 'other range',
            departmentErpId: 'dept-1',
            channelId: f.channel,
            headAdministratorId: '1',
            type: 'product',
        }),
    );
    target = Number(saved.id);
    for (const territoryId of [source, target]) {
        await f.dataSource.query(
            `INSERT INTO "territory_assignee" ("uuid", "territoryId", "administratorId", "validFrom") VALUES (gen_random_uuid(), $1, '1', '2026-01-01')`,
            [territoryId],
        );
    }
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const create = async (
    territoryId: number,
    basis: 'orders' | 'sales',
): Promise<{ planId: number; versionId: number }> => {
    const { plan, version } = await f.plans.createPlan(f.ctx, {
        periodStart: period.from,
        periodEnd: period.to,
        departmentErpId: 'dept-1',
        territoryId,
        ownerAdministratorId: '9',
        basis,
        kpiCodes: ['turnover'],
        createdByAdministratorId: '1',
    });
    return { planId: plan.id as number, versionId: version.id as number };
};

const moveBrandToTarget = async (): Promise<void> => {
    await f.setBrand(99, today);
    const [{ id }] = await f.dataSource.query(`SELECT id FROM counterparty WHERE "erpId" = 'cp-1'`);
    await f.members.add(f.ctx, target, [Number(id)]);
    await f.rules.set(f.ctx, target, [{ exclude: false, filter: { manufacturerIds: [10] } }]);
};

describe.each(['orders', 'sales'] as const)('on the %s basis', basis => {
    it('a product move leaves the earlier days with the former holder, the rest with the new one', async () => {
        const primary = await create(f.primary, basis);
        const former = await create(source, basis);
        const holder = await create(target, basis);
        await moveBrandToTarget();
        await f.dataSource.query(
            `UPDATE "sales_plan_version" SET "status" = 'returned' WHERE "id" = $1`,
            [holder.versionId],
        );
        const revised = await f.plans.revise(f.ctx, holder.planId, null, '1');

        const before = await customerFact(f, former.versionId);
        const after = await customerFact(f, revised.id as number);
        const rest = await customerFact(f, primary.versionId);

        expect(before).toBe(period.daysBeforeToday * SOLD_PER_DAY['p-bolt']);
        expect(after).toBe(period.daysFromToday * SOLD_PER_DAY['p-bolt']);
        expect(rest).toBe(period.days * SOLD_PER_DAY['p-nut']);
    });

    it('a range gained today leaves the unrevised primary plan and enters the unrevised product plan', async () => {
        const primary = await create(f.primary, basis);
        const product = await create(source, basis);
        await f.rules.set(f.ctx, source, [
            { exclude: false, filter: { manufacturerIds: [10, 20] } },
        ]);

        const gained = period.daysFromToday * SOLD_PER_DAY['p-nut'];
        expect(await customerFact(f, product.versionId)).toBe(
            period.days * SOLD_PER_DAY['p-bolt'] + gained,
        );
        expect(await customerFact(f, primary.versionId)).toBe(
            period.daysBeforeToday * SOLD_PER_DAY['p-nut'],
        );
    });
});
