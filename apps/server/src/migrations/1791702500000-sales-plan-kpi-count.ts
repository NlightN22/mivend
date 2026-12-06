import { MigrationInterface, QueryRunner } from 'typeorm';

// Parameters of a KPI counted in units (#464).
export class SalesPlanKpiCount1791702500000 implements MigrationInterface {
    name = 'SalesPlanKpiCount1791702500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sales_plan_metric" ADD "countParams" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sales_plan_metric" DROP COLUMN "countParams"`);
    }
}
