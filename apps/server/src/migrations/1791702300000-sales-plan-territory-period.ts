import { MigrationInterface, QueryRunner } from 'typeorm';

// Overlap among live territory plans is checked under a lock; a closed plan no longer reserves its exact period.
export class SalesPlanTerritoryPeriod1791702300000 implements MigrationInterface {
    name = 'SalesPlanTerritoryPeriod1791702300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_sales_plan_territory_period"`);
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_territory_period" ON "sales_plan" ("territoryId", "periodStart", "periodEnd") WHERE "territoryId" IS NOT NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_sales_plan_territory_period"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_territory_period" ON "sales_plan" ("territoryId", "periodStart", "periodEnd") WHERE "territoryId" IS NOT NULL`,
        );
    }
}
