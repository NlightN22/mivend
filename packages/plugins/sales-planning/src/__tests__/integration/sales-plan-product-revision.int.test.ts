import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { createCompositionFixture, PERIOD, type CompositionFixture } from './composition-fixture';

// Real Postgres, real territory writers: a product territory plan is revised exactly like a primary one.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_product_revision');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const territoryOf = async (type: string): Promise<number> => {
    const [{ id }] = await f.dataSource.query(`SELECT id FROM territory WHERE type = $1`, [type]);
    await f.dataSource.query(
        `INSERT INTO "territory_assignee" ("uuid", "territoryId", "administratorId", "validFrom")
         SELECT gen_random_uuid(), $1, '1', '2026-01-01'
         WHERE NOT EXISTS (SELECT 1 FROM "territory_assignee" WHERE "territoryId" = $1)`,
        [id],
    );
    return Number(id);
};

describe.each(['primary', 'product'])('revision of a %s territory plan', type => {
    it('re-takes members and ranges, keeps the amounts and refuses a second plan of the period', async () => {
        const territoryId = await territoryOf(type);
        const input = {
            periodStart: PERIOD.from,
            periodEnd: PERIOD.to,
            departmentErpId: 'dept-1',
            territoryId,
            ownerAdministratorId: '9',
            basis: 'orders' as const,
            kpiCodes: ['turnover'],
            createdByAdministratorId: '1',
        };
        const { plan, version } = await f.plans.createPlan(f.ctx, input);
        const lines = f.dataSource.getRepository(SalesPlanLine);
        await lines.update(
            { versionId: version.id as number, subjectId: await f.partnerUuid(1) },
            { amount: 500, targetAmount: 500 },
        );
        await f.dataSource.query(
            `UPDATE "sales_plan_version" SET "status" = 'approved' WHERE "id" = $1`,
            [version.id],
        );
        await f.dataSource.query(
            `UPDATE "sales_plan" SET "effectiveVersionId" = $1 WHERE "id" = $2`,
            [version.id, plan.id],
        );
        await f.addMember(2, f.ctx, '2998-01-01');

        const next = await f.plans.revise(f.ctx, plan.id as number, 'a new member', '1');

        expect(next.snapshot?.members).toEqual(
            [await f.partnerUuid(1), await f.partnerUuid(2)].sort(),
        );
        const kept = await lines.findOneByOrFail({
            versionId: next.id as number,
            subjectId: await f.partnerUuid(1),
        });
        expect(Number(kept.amount)).toBe(500);
        const ranges = await f.dataSource.query(
            `SELECT DISTINCT "partnerUuid"::text AS "partnerUuid" FROM "sales_plan_version_range" WHERE "versionId" = $1 ORDER BY 1`,
            [next.id],
        );
        expect(ranges).toEqual(
            [await f.partnerUuid(1), await f.partnerUuid(2)]
                .sort()
                .map(partnerUuid => ({ partnerUuid })),
        );
        await expect(f.plans.createPlan(f.ctx, input)).rejects.toMatchObject({
            extensions: { code: 'SALES_PLAN_PERIOD_OVERLAP' },
        });
    });
});
