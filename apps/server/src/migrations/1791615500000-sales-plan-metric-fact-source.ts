import { MigrationInterface, QueryRunner } from 'typeorm';

// Which analytics measure returns the fact of a plan metric; the measure list stays data, not code (#419).
export class SalesPlanMetricFactSource1791615500000 implements MigrationInterface {
    name = 'SalesPlanMetricFactSource1791615500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "sales_plan_metric" ADD "factSource" character varying`,
        );
        await queryRunner.query(
            `UPDATE "sales_plan_metric" SET "factSource" = 'turnover' WHERE "code" = 'turnover'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sales_plan_metric" DROP COLUMN "factSource"`);
    }
}
