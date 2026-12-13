import { MigrationInterface, QueryRunner } from 'typeorm';

const MAP = `CREATE TEMP TABLE "_plan_partner_map" AS
    SELECT c."erpId", p."uuid"::text AS "partnerUuid" FROM "counterparty" c
    JOIN "partner_counterparty" pc ON pc."counterpartyId" = c."id" AND pc."validTo" IS NULL
    JOIN "partner" p ON p."id" = pc."partnerId" WHERE c."erpId" IS NOT NULL`;

// Every counterparty a plan names: customer lines, frozen members and frozen range rows.
const NAMED = `SELECT l."subjectId" AS "erpId" FROM "sales_plan_line" l WHERE l."kind" = 'customer'
    UNION SELECT e FROM "sales_plan_version" v, jsonb_array_elements_text(COALESCE(v."snapshot" -> 'members', '[]'::jsonb)) e
    UNION SELECT r."customerErpId" FROM "sales_plan_version_range" r`;

// #471 P4.1: plans are keyed by partner. A customer line becomes a partner line of the partner the counterparty is linked to now.
export class SalesPlanPartnerKeys1791806500000 implements MigrationInterface {
    name = 'SalesPlanPartnerKeys1791806500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "_plan_partner_map"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "_plan_ranges"`);
        await queryRunner.query(MAP);
        const lost: Array<{ erpId: string }> = await queryRunner.query(
            `SELECT n."erpId" FROM (${NAMED}) n WHERE NOT EXISTS (SELECT 1 FROM "_plan_partner_map" m WHERE m."erpId" = n."erpId") ORDER BY 1 LIMIT 20`,
        );
        if (lost.length > 0) {
            await queryRunner.query(`DROP TABLE "_plan_partner_map"`);
            throw new Error(
                `Plans name counterparties without an open partner link: ${lost.map(r => r.erpId).join(', ')}`,
            );
        }
        await queryRunner.query(
            `WITH g AS (SELECT l."versionId", l."parentLineId", l."metric", m."partnerUuid", min(l."id") AS "keep",
                    sum(l."targetAmount") AS "target", sum(l."proposalAmount") AS "proposal", sum(l."amount") AS "amount"
                FROM "sales_plan_line" l JOIN "_plan_partner_map" m ON m."erpId" = l."subjectId"
                WHERE l."kind" = 'customer' GROUP BY 1, 2, 3, 4)
             UPDATE "sales_plan_line" l SET "kind" = 'partner', "subjectId" = g."partnerUuid",
                "targetAmount" = g."target", "proposalAmount" = g."proposal", "amount" = g."amount"
             FROM g WHERE l."id" = g."keep"`,
        );
        await queryRunner.query(`DELETE FROM "sales_plan_line" WHERE "kind" = 'customer'`);
        await queryRunner.query(
            `UPDATE "sales_plan_version" v SET "snapshot" = jsonb_set(v."snapshot", '{members}',
                (SELECT COALESCE(jsonb_agg(x."partnerUuid" ORDER BY x."partnerUuid"), '[]'::jsonb)
                   FROM (SELECT DISTINCT m."partnerUuid" FROM jsonb_array_elements_text(v."snapshot" -> 'members') e
                         JOIN "_plan_partner_map" m ON m."erpId" = e) x))
             WHERE jsonb_typeof(v."snapshot" -> 'members') = 'array'`,
        );
        await queryRunner.query(
            `UPDATE "sales_plan_version" v SET "snapshot" = jsonb_set(v."snapshot", '{kpis}',
                (SELECT jsonb_object_agg(k.key, CASE WHEN k.value #>> '{count,countingUnit}' = 'counterparty'
                    THEN jsonb_set(k.value, '{count,countingUnit}', '"partner"') ELSE k.value END)
                   FROM jsonb_each(v."snapshot" -> 'kpis') k))
             WHERE jsonb_typeof(v."snapshot" -> 'kpis') = 'object'
               AND EXISTS (SELECT 1 FROM jsonb_each(v."snapshot" -> 'kpis') k WHERE k.value #>> '{count,countingUnit}' = 'counterparty')`,
        );
        await queryRunner.query(
            `UPDATE "sales_plan_metric" SET "countParams" = jsonb_set("countParams", '{countingUnit}', '"partner"')
             WHERE "countParams" ->> 'countingUnit' = 'counterparty'`,
        );
        await queryRunner.query(`ALTER TABLE "sales_plan_version_range" ADD "partnerUuid" uuid`);
        await queryRunner.query(
            `ALTER TABLE "sales_plan_version_range" ALTER COLUMN "customerErpId" DROP NOT NULL`,
        );
        await queryRunner.query(
            `CREATE TEMP TABLE "_plan_ranges" AS
             SELECT DISTINCT r."versionId", m."partnerUuid"::uuid AS "partnerUuid", r."productErpId", r."productTerritoryId", r."validFrom", r."validTo"
             FROM "sales_plan_version_range" r JOIN "_plan_partner_map" m ON m."erpId" = r."customerErpId"`,
        );
        await queryRunner.query(`DELETE FROM "sales_plan_version_range"`);
        await queryRunner.query(
            `INSERT INTO "sales_plan_version_range" ("versionId", "partnerUuid", "productErpId", "productTerritoryId", "validFrom", "validTo")
             SELECT "versionId", "partnerUuid", "productErpId", "productTerritoryId", "validFrom", "validTo" FROM "_plan_ranges"`,
        );
        await queryRunner.query(
            `ALTER TABLE "sales_plan_version_range" ALTER COLUMN "partnerUuid" SET NOT NULL`,
        );
        await queryRunner.query(`DROP INDEX "IDX_sales_plan_version_range_version"`);
        await queryRunner.query(
            `ALTER TABLE "sales_plan_version_range" DROP COLUMN "customerErpId"`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_version_range_version" ON "sales_plan_version_range" ("versionId", "partnerUuid")`,
        );
        await queryRunner.query(`DROP TABLE "_plan_ranges"`);
        await queryRunner.query(`DROP TABLE "_plan_partner_map"`);
    }

    public async down(): Promise<void> {
        throw new Error(
            'The partner keys of the plans cannot be turned back into counterparty keys',
        );
    }
}
