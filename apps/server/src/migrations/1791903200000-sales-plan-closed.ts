import { MigrationInterface, QueryRunner } from 'typeorm';

// A cancelled, rejected or withdrawn company or distribution plan no longer blocks its month: the unique index covers live plans only.
export class SalesPlanClosed1791903200000 implements MigrationInterface {
    name = 'SalesPlanClosed1791903200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "sales_plan" ADD COLUMN "closed" boolean NOT NULL DEFAULT false`,
        );
        await queryRunner.query(`UPDATE "sales_plan" p SET "closed" = true
             WHERE NOT (EXISTS (SELECT 1 FROM "sales_plan_version" v
                                 WHERE v."planId" = p."id" AND v."status" IN ('draft', 'submitted', 'approved'))
                OR (SELECT v."status" FROM "sales_plan_version" v WHERE v."planId" = p."id"
                     ORDER BY v."versionNumber" DESC LIMIT 1) = 'returned')`);
        await queryRunner.query(`DROP INDEX "IDX_sales_plan_company_period"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_company_period" ON "sales_plan" ("modelId", "periodStart", "periodEnd") WHERE "departmentErpId" IS NULL AND "closed" = false`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_sales_plan_company_period"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_company_period" ON "sales_plan" ("modelId", "periodStart", "periodEnd") WHERE "departmentErpId" IS NULL`,
        );
        await queryRunner.query(`ALTER TABLE "sales_plan" DROP COLUMN "closed"`);
    }
}
