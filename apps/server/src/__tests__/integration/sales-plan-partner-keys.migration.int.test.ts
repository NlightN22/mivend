import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SalesPlanPartnerKeys1791806500000 } from '../../migrations/1791806500000-sales-plan-partner-keys';

const { schema, extra } = testSchemaOptions('sales_plan_partner_keys_migration');
let dataSource: DataSource;
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

const SCHEMA_SQL = `
    DROP TABLE IF EXISTS "sales_plan_line", "sales_plan_version", "sales_plan_metric", "sales_plan_version_range",
        "partner_counterparty", "partner", "counterparty";
    CREATE TABLE "counterparty" ("id" serial PRIMARY KEY, "erpId" varchar);
    CREATE TABLE "partner" ("id" serial PRIMARY KEY, "uuid" uuid NOT NULL);
    CREATE TABLE "partner_counterparty" ("partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date);
    CREATE TABLE "sales_plan_line" ("id" serial PRIMARY KEY, "versionId" int, "parentLineId" int, "kind" varchar,
        "subjectId" varchar, "metric" varchar, "targetAmount" bigint, "proposalAmount" bigint, "amount" bigint);
    CREATE TABLE "sales_plan_version" ("id" int PRIMARY KEY, "snapshot" jsonb);
    CREATE TABLE "sales_plan_metric" ("code" varchar, "countParams" jsonb);
    CREATE TABLE "sales_plan_version_range" ("id" serial PRIMARY KEY, "versionId" int, "customerErpId" varchar NOT NULL,
        "productErpId" varchar, "productTerritoryId" int, "validFrom" date, "validTo" date);
    CREATE INDEX "IDX_sales_plan_version_range_version" ON "sales_plan_version_range" ("versionId", "customerErpId");`;

// Two counterparties of partner A, one of partner B; c4 had its link closed, c9 never had one.
const SEED_SQL = `
    INSERT INTO "counterparty" ("erpId") VALUES ('c1'), ('c2'), ('c3'), ('c4'), ('c9');
    INSERT INTO "partner" ("uuid") VALUES ('${A}'), ('${B}');
    INSERT INTO "partner_counterparty" VALUES (1, 1, '2020-01-01', NULL), (1, 2, '2020-01-01', NULL),
        (2, 3, '2020-01-01', NULL), (2, 4, '2020-01-01', '2021-01-01');
    INSERT INTO "sales_plan_version" VALUES
        (1, '{"members": ["c1", "c2", "c3"], "kpis": {"acb": {"count": {"countingUnit": "counterparty"}}, "turnover": {}}}'),
        (2, '{"kpis": {}}');
    INSERT INTO "sales_plan_metric" VALUES ('acb', '{"countingUnit": "counterparty", "window": "calendarMonth"}'), ('turnover', NULL);
    INSERT INTO "sales_plan_line" ("versionId", "parentLineId", "kind", "subjectId", "metric", "targetAmount", "proposalAmount", "amount") VALUES
        (1, NULL, 'manager', 'm1', 'turnover', 0, NULL, 0),
        (1, 1, 'customer', 'c1', 'turnover', 100, NULL, 100),
        (1, 1, 'customer', 'c2', 'turnover', 50, 40, 60),
        (1, 1, 'customer', 'c3', 'turnover', 7, NULL, 7),
        (1, NULL, 'manager', 'm2', 'turnover', 0, NULL, 0),
        (1, 5, 'customer', 'c1', 'turnover', 9, NULL, 9);
    INSERT INTO "sales_plan_version_range" ("versionId", "customerErpId", "productErpId", "productTerritoryId", "validFrom", "validTo") VALUES
        (1, 'c1', 'p1', 5, '2026-01-01', NULL), (1, 'c2', 'p1', 5, '2026-01-01', NULL), (1, 'c3', 'p1', 5, '2026-01-01', '2026-06-01');`;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
});

beforeEach(async () => {
    await dataSource.query(SCHEMA_SQL);
    await dataSource.query(SEED_SQL);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const up = async (): Promise<void> => {
    const qr = dataSource.createQueryRunner();
    try {
        await new SalesPlanPartnerKeys1791806500000().up(qr);
    } finally {
        await qr.release();
    }
};

describe('sales plan partner keys migration (integration, real Postgres)', () => {
    it('turns customer lines into partner lines, adding the lines of counterparties of one partner under one parent', async () => {
        await dataSource.query(`DELETE FROM "sales_plan_version_range"`);
        await dataSource.query(
            `INSERT INTO "sales_plan_version_range" ("versionId", "customerErpId") VALUES (1, 'c1')`,
        );
        await dataSource.query(`DELETE FROM "partner_counterparty" WHERE "counterpartyId" = 4`);
        await up();
        const rows = await dataSource.query(
            `SELECT "parentLineId", "kind", "subjectId", "targetAmount"::int AS "target", "proposalAmount"::int AS "proposal", "amount"::int AS "amount"
             FROM "sales_plan_line" WHERE "kind" <> 'manager' ORDER BY "parentLineId", "subjectId"`,
        );
        expect(rows).toEqual([
            {
                parentLineId: 1,
                kind: 'partner',
                subjectId: A,
                target: 150,
                proposal: 40,
                amount: 160,
            },
            {
                parentLineId: 1,
                kind: 'partner',
                subjectId: B,
                target: 7,
                proposal: null,
                amount: 7,
            },
            {
                parentLineId: 5,
                kind: 'partner',
                subjectId: A,
                target: 9,
                proposal: null,
                amount: 9,
            },
        ]);
        expect(
            await dataSource.query(`SELECT 1 FROM "sales_plan_line" WHERE "kind" = 'customer'`),
        ).toEqual([]);
    });

    it('rewrites the frozen members, the counting unit and the frozen ranges to partners', async () => {
        await dataSource.query(`DELETE FROM "partner_counterparty" WHERE "counterpartyId" = 4`);
        await up();
        const [one, two] = await dataSource.query(
            `SELECT "snapshot" FROM "sales_plan_version" ORDER BY "id"`,
        );
        expect(one.snapshot.members).toEqual([A, B]);
        expect(one.snapshot.kpis.acb.count.countingUnit).toBe('partner');
        expect(one.snapshot.kpis.turnover).toEqual({});
        expect(two.snapshot).toEqual({ kpis: {} });
        const [metric] = await dataSource.query(
            `SELECT "countParams" FROM "sales_plan_metric" WHERE "code" = 'acb'`,
        );
        expect(metric.countParams.countingUnit).toBe('partner');
        const ranges = await dataSource.query(
            `SELECT "partnerUuid"::text AS "partnerUuid", "productErpId", "validTo"::text AS "validTo" FROM "sales_plan_version_range" ORDER BY 1`,
        );
        expect(ranges).toEqual([
            { partnerUuid: A, productErpId: 'p1', validTo: null },
            { partnerUuid: B, productErpId: 'p1', validTo: '2026-06-01' },
        ]);
        const columns = await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'sales_plan_version_range'`,
        );
        expect(columns.map((c: { column_name: string }) => c.column_name)).not.toContain(
            'customerErpId',
        );
        const [index] = await dataSource.query(
            `SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'IDX_sales_plan_version_range_version'`,
        );
        expect(index.indexdef).toContain('"partnerUuid"');
    });

    it('fails loudly, naming the counterparties without an open partner link, and changes nothing', async () => {
        await dataSource.query(
            `INSERT INTO "sales_plan_line" ("versionId", "parentLineId", "kind", "subjectId", "metric", "targetAmount", "amount")
             VALUES (1, 1, 'customer', 'c4', 'turnover', 1, 1), (1, 1, 'customer', 'c9', 'turnover', 1, 1)`,
        );
        await expect(up()).rejects.toThrow(/c4, c9/);
        expect(
            (await dataSource.query(`SELECT 1 FROM "sales_plan_line" WHERE "kind" = 'customer'`))
                .length,
        ).toBe(6);
        expect(
            (await dataSource.query(`SELECT 1 FROM "sales_plan_line" WHERE "kind" = 'partner'`))
                .length,
        ).toBe(0);
    });

    it('fails on a frozen member or a frozen range of a counterparty without a partner too', async () => {
        await dataSource.query(`DELETE FROM "sales_plan_line" WHERE "kind" = 'customer'`);
        await dataSource.query(
            `INSERT INTO "sales_plan_version_range" ("versionId", "customerErpId") VALUES (1, 'c4')`,
        );
        await expect(up()).rejects.toThrow(/c4/);
        await dataSource.query(
            `DELETE FROM "sales_plan_version_range" WHERE "customerErpId" = 'c4'`,
        );
        await dataSource.query(
            `UPDATE "sales_plan_version" SET "snapshot" = '{"members": ["c9"]}' WHERE "id" = 2`,
        );
        await expect(up()).rejects.toThrow(/c9/);
    });

    it('cannot be turned back', async () => {
        await expect(new SalesPlanPartnerKeys1791806500000().down()).rejects.toThrow(
            /cannot be turned back/,
        );
    });
});
