import { MigrationInterface, QueryRunner } from 'typeorm';

// Frozen composition of territory plan versions; the backfill takes today's live data (best effort, docs/sales-planning.md).
export class SalesPlanFrozenComposition1791701000000 implements MigrationInterface {
    name = 'SalesPlanFrozenComposition1791701000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_plan_version_range" ("id" SERIAL NOT NULL, "versionId" integer NOT NULL, "customerErpId" character varying NOT NULL, "productErpId" character varying NOT NULL, "productTerritoryId" integer NOT NULL, "validFrom" date NOT NULL, "validTo" date, CONSTRAINT "PK_sales_plan_version_range" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_version_range_version" ON "sales_plan_version_range" ("versionId", "customerErpId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_plan_version_rule" ("id" SERIAL NOT NULL, "versionId" integer NOT NULL, "ruleUuid" uuid NOT NULL, "productTerritoryId" integer NOT NULL, "exclude" boolean NOT NULL, "validFrom" date NOT NULL, "validTo" date, "filter" jsonb NOT NULL, CONSTRAINT "PK_sales_plan_version_rule" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_version_rule_version" ON "sales_plan_version_rule" ("versionId")`,
        );
        // Approved snapshots lost their member list, so the customer lines count as members too.
        await queryRunner.query(`
            WITH versions AS (
                SELECT v."id", v."snapshot", p."territoryId", p."periodStart", p."periodEnd"
                  FROM "sales_plan_version" v JOIN "sales_plan" p ON p."id" = v."planId"
                 WHERE p."territoryId" IS NOT NULL AND v."status" IN ('draft', 'submitted', 'approved')
            ), members AS (
                SELECT v."id", m."erpId" FROM versions v
                 CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(v."snapshot"->'members', '[]'::jsonb)) AS m("erpId")
                UNION
                SELECT v."id", l."subjectId" FROM versions v
                  JOIN "sales_plan_line" l ON l."versionId" = v."id" AND l."kind" = 'customer'
            )
            INSERT INTO "sales_plan_version_range"
                ("versionId", "customerErpId", "productErpId", "productTerritoryId", "validFrom", "validTo")
            SELECT v."id", c."erpId", pr."customFieldsExternalid", cp."territoryId", cp."validFrom", cp."validTo"
              FROM versions v
              JOIN members m ON m."id" = v."id"
              JOIN "territory" t ON t."id" = v."territoryId"
              JOIN "counterparty" c ON c."erpId" = m."erpId"
              JOIN "territory_counterparty_product" cp ON cp."counterpartyId" = c."id" AND cp."channelId" = t."channelId"
               AND (CASE WHEN t."type" = 'product' THEN cp."territoryId" = t."id" ELSE cp."territoryId" <> t."id" END)
              JOIN "product" pr ON pr."id" = cp."productId"
             WHERE pr."customFieldsExternalid" IS NOT NULL AND pr."customFieldsExternalid" <> ''
               AND cp."validFrom" <= v."periodEnd" AND (cp."validTo" IS NULL OR cp."validTo" > v."periodStart")`);
        await queryRunner.query(`
            INSERT INTO "sales_plan_version_rule"
                ("versionId", "ruleUuid", "productTerritoryId", "exclude", "validFrom", "validTo", "filter")
            SELECT v."id", r."uuid", r."territoryId", r."exclude", r."validFrom", r."validTo", r."filter"
              FROM "sales_plan_version" v
              JOIN "sales_plan" p ON p."id" = v."planId"
              JOIN "territory" t ON t."id" = p."territoryId"
              JOIN "territory_product_rule" r ON r."territoryId" IN (
                    SELECT "productTerritoryId" FROM "sales_plan_version_range" x WHERE x."versionId" = v."id"
                    UNION SELECT t."id" WHERE t."type" = 'product')
             WHERE v."status" IN ('draft', 'submitted', 'approved')
               AND r."validFrom" <= p."periodEnd" AND (r."validTo" IS NULL OR r."validTo" > p."periodStart")
               AND (r."validTo" IS NULL OR r."validTo" > r."validFrom")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "sales_plan_version_rule"`);
        await queryRunner.query(`DROP TABLE "sales_plan_version_range"`);
    }
}
