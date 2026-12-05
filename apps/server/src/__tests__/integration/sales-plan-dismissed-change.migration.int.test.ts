import { DataSource, type MigrationInterface } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SalesPlanRangeDismissal1791702400000 } from '../../migrations/1791702400000-sales-plan-range-dismissal';
import { SalesPlanDismissedChange1791702460000 } from '../../migrations/1791702460000-sales-plan-dismissed-change';

const { schema, extra } = testSchemaOptions('sales_plan_dismissed_change_migration');
const HELD = '00000000-0000-4000-8000-000000000001';
const GONE = '00000000-0000-4000-8000-000000000002';
let dataSource: DataSource;

const migrate = async (migration: MigrationInterface): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await migration.up(runner);
    } finally {
        await runner.release();
    }
};

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(`
        CREATE TABLE "territory" ("id" int PRIMARY KEY, "name" varchar);
        CREATE TABLE "sales_plan" ("id" int PRIMARY KEY, "territoryId" int);
        CREATE TABLE "territory_range_change" ("uuid" uuid, "territoryId" int, "effectiveFrom" date, "counterpartyIds" int[], "productIds" int[]);
        CREATE TABLE "territory_member" ("territoryId" int, "counterpartyId" int, "validFrom" date, "validTo" date);
        CREATE TABLE "territory_counterparty_product" ("counterpartyId" int, "productId" int, "territoryId" int, "validFrom" date, "validTo" date);
        INSERT INTO "territory" VALUES (1, 'Primary'), (2, 'Brand desk');
        INSERT INTO "sales_plan" VALUES (1, 1);
        INSERT INTO "territory_range_change" VALUES
            ('${HELD}', 2, '2026-12-03', '{1,2}', '{1,2,3}'),
            ('${GONE}', 2, '2026-12-04', '{7,8}', '{9}');
        INSERT INTO "territory_member" VALUES (1, 1, '2026-01-01', NULL);
        INSERT INTO "territory_counterparty_product" VALUES
            (1, 1, 2, '2026-12-03', NULL), (1, 2, 2, '2026-12-03', NULL), (2, 3, 2, '2026-12-03', NULL);`);
    await migrate(new SalesPlanRangeDismissal1791702400000());
    for (const uuid of [HELD, GONE]) {
        await dataSource.query(
            `INSERT INTO "sales_plan_range_dismissal" ("uuid", "planId", "changeUuid", "comment", "dismissedByAdministratorId")
             VALUES (gen_random_uuid(), 1, $1, 'kept', '1')`,
            [uuid],
        );
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('dismissed change migration (integration, real Postgres)', () => {
    it('keeps existing dismissals and describes them from their range change', async () => {
        await migrate(new SalesPlanDismissedChange1791702460000());
        const rows = await dataSource.query(
            `SELECT "comment", "change" FROM "sales_plan_range_dismissal" ORDER BY "id"`,
        );
        const shown = { kind: 'range', territoryName: 'Brand desk' };
        expect(rows).toEqual([
            {
                comment: 'kept',
                change: { ...shown, effectiveFrom: '2026-12-03', customers: 1, products: 2 },
            },
            // Nothing of the plan's members is left: the recorded gain is shown.
            {
                comment: 'kept',
                change: { ...shown, effectiveFrom: '2026-12-04', customers: 2, products: 1 },
            },
        ]);
    });
});
