import { MigrationInterface, QueryRunner } from 'typeorm';

// A plan can belong to one territory; a department then has one plan per territory, not one per period (#433).
export class SalesPlanTerritory1791616700000 implements MigrationInterface {
    name = 'SalesPlanTerritory1791616700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sales_plan" ADD "territoryId" integer`);
        await queryRunner.query(`DROP INDEX "public"."IDX_sales_plan_department_period"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_department_period" ON "sales_plan" ("departmentErpId", "periodStart", "periodEnd") WHERE "territoryId" IS NULL`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_territory_period" ON "sales_plan" ("territoryId", "periodStart", "periodEnd") WHERE "territoryId" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_sales_plan_territory_period"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_sales_plan_department_period"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_department_period" ON "sales_plan" ("departmentErpId", "periodStart", "periodEnd")`,
        );
        await queryRunner.query(`ALTER TABLE "sales_plan" DROP COLUMN "territoryId"`);
    }
}
