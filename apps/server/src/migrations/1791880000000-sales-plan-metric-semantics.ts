import { MigrationInterface, QueryRunner } from 'typeorm';

// Metric definition fields of the performance stage: time semantics, attribution policy, dimensions (#471).
export class SalesPlanMetricSemantics1791880000000 implements MigrationInterface {
    name = 'SalesPlanMetricSemantics1791880000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "sales_plan_metric" ADD COLUMN IF NOT EXISTS "timeSemantics" character varying NOT NULL DEFAULT 'business_date', ADD COLUMN IF NOT EXISTS "attributionPolicy" character varying NOT NULL DEFAULT 'primary_owner_by_date', ADD COLUMN IF NOT EXISTS "supportedDimensions" jsonb NOT NULL DEFAULT '["partner","territory","manager"]'::jsonb`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "sales_plan_metric" DROP COLUMN IF EXISTS "timeSemantics", DROP COLUMN IF EXISTS "attributionPolicy", DROP COLUMN IF EXISTS "supportedDimensions"`,
        );
    }
}
