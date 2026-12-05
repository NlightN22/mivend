import { MigrationInterface, QueryRunner } from 'typeorm';

// Rows written before the column are all range changes; counts follow the card read, else the recorded gain (#457).
const BACKFILL = `UPDATE "sales_plan_range_dismissal" d SET "change" = (
    SELECT jsonb_build_object(
        'kind', 'range',
        'territoryName', COALESCE(t."name", ''),
        'effectiveFrom', COALESCE(ch."effectiveFrom", d."createdAt"::date)::text,
        'customers', COALESCE(NULLIF(held.customers, 0), cardinality(ch."counterpartyIds"), 0),
        'products', COALESCE(NULLIF(held.products, 0), cardinality(ch."productIds"), 0))
    FROM (SELECT 1) one
    LEFT JOIN "territory_range_change" ch ON ch."uuid" = d."changeUuid"
    LEFT JOIN "territory" t ON t."id" = ch."territoryId"
    LEFT JOIN "sales_plan" p ON p."id" = d."planId"
    LEFT JOIN LATERAL (
        SELECT count(DISTINCT x."counterpartyId")::int AS customers, count(DISTINCT x."productId")::int AS products
        FROM "territory_counterparty_product" x
        JOIN "territory_member" m ON m."territoryId" = p."territoryId" AND m."counterpartyId" = x."counterpartyId"
         AND daterange(m."validFrom", m."validTo") && daterange(x."validFrom", x."validTo")
        WHERE x."territoryId" = ch."territoryId" AND x."counterpartyId" = ANY(ch."counterpartyIds")
          AND x."productId" = ANY(ch."productIds") AND (x."validTo" IS NULL OR x."validTo" > ch."effectiveFrom")
    ) held ON true)`;

// What a dismissal answered (range change or territory transfer), for the list on the plan card (#457).
export class SalesPlanDismissedChange1791702460000 implements MigrationInterface {
    name = 'SalesPlanDismissedChange1791702460000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sales_plan_range_dismissal" ADD "change" jsonb`);
        await queryRunner.query(BACKFILL);
        await queryRunner.query(
            `ALTER TABLE "sales_plan_range_dismissal" ALTER COLUMN "change" SET NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sales_plan_range_dismissal" DROP COLUMN "change"`);
    }
}
