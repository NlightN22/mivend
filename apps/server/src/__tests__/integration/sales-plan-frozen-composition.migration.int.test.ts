import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SalesPlanFrozenComposition1791701000000 } from '../../migrations/1791701000000-sales-plan-frozen-composition';

const { schema, extra } = testSchemaOptions('sales_plan_frozen_composition_migration');
let dataSource: DataSource;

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
        CREATE TABLE "territory" ("id" serial PRIMARY KEY, "channelId" int, "type" varchar);
        CREATE TABLE "counterparty" ("id" serial PRIMARY KEY, "erpId" varchar);
        CREATE TABLE "product" ("id" serial PRIMARY KEY, "customFieldsExternalid" varchar);
        CREATE TABLE "territory_counterparty_product" ("counterpartyId" int, "channelId" int, "productId" int, "territoryId" int, "validFrom" date, "validTo" date);
        CREATE TABLE "territory_product_rule" ("uuid" uuid, "territoryId" int, "exclude" boolean, "validFrom" date, "validTo" date, "filter" jsonb);
        CREATE TABLE "sales_plan" ("id" int PRIMARY KEY, "territoryId" int, "periodStart" date, "periodEnd" date);
        CREATE TABLE "sales_plan_version" ("id" int PRIMARY KEY, "planId" int, "status" varchar, "snapshot" jsonb);
        CREATE TABLE "sales_plan_line" ("versionId" int, "kind" varchar, "subjectId" varchar);
        INSERT INTO "territory" ("channelId", "type") VALUES (1, 'primary'), (1, 'product'), (2, 'product');
        INSERT INTO "counterparty" ("erpId") VALUES ('c1'), ('c2');
        INSERT INTO "product" ("customFieldsExternalid") VALUES ('p1'), ('p2');
        INSERT INTO "territory_counterparty_product" VALUES
            (1, 1, 1, 2, '2026-01-01', NULL), (2, 1, 2, 2, '2026-01-01', NULL),
            (1, 2, 2, 3, '2026-01-01', NULL), (1, 1, 2, 2, '2027-06-01', NULL);
        INSERT INTO "territory_product_rule" VALUES
            (gen_random_uuid(), 2, false, '2026-01-01', NULL, '{"manufacturerIds":[1]}'),
            (gen_random_uuid(), 2, false, '2025-01-01', '2026-01-01', '{}'),
            (gen_random_uuid(), 3, false, '2026-01-01', NULL, '{}');
        INSERT INTO "sales_plan" VALUES (1, 1, '2026-12-01', '2026-12-31'), (2, 2, '2026-12-01', '2026-12-31'), (3, NULL, '2026-12-01', '2026-12-31');
        INSERT INTO "sales_plan_version" VALUES
            (1, 1, 'approved', '{}'), (2, 1, 'draft', '{"members":["c2"]}'), (3, 1, 'superseded', '{"members":["c1"]}'),
            (4, 2, 'submitted', '{"members":["c1"]}'), (5, 3, 'approved', '{}');
        INSERT INTO "sales_plan_line" VALUES (1, 'customer', 'c1'), (1, 'manager', 'c2'), (5, 'customer', 'c1'), (2, 'customer', 'c1');`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('frozen plan composition migration (integration, real Postgres)', () => {
    it('backfills approved, submitted and draft territory versions from the live ranges and rules', async () => {
        const qr = dataSource.createQueryRunner();
        try {
            await new SalesPlanFrozenComposition1791701000000().up(qr);
        } finally {
            await qr.release();
        }
        const ranges = await dataSource.query(
            `SELECT "versionId", "customerErpId", "productErpId", "productTerritoryId" FROM "sales_plan_version_range" ORDER BY 1, 2, 3`,
        );
        expect(ranges).toEqual(
            [
                [1, 'c1', 'p1', 2],
                [2, 'c1', 'p1', 2],
                [2, 'c2', 'p2', 2],
                [4, 'c1', 'p1', 2],
            ].map(([versionId, customerErpId, productErpId, productTerritoryId]) => ({
                versionId,
                customerErpId,
                productErpId,
                productTerritoryId,
            })),
        );
        const rules = await dataSource.query(
            `SELECT "versionId", "productTerritoryId" FROM "sales_plan_version_rule" ORDER BY 1`,
        );
        expect(rules).toEqual([1, 2, 4].map(versionId => ({ versionId, productTerritoryId: 2 })));
    });
});
