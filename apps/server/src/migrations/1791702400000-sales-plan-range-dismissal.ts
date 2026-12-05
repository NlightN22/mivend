import { MigrationInterface, QueryRunner } from 'typeorm';

// "This range change does not affect the plan", with who, when and why (#457).
export class SalesPlanRangeDismissal1791702400000 implements MigrationInterface {
    name = 'SalesPlanRangeDismissal1791702400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_plan_range_dismissal" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "planId" integer NOT NULL, "changeUuid" uuid NOT NULL, "comment" text NOT NULL, "dismissedByAdministratorId" character varying NOT NULL, CONSTRAINT "PK_sales_plan_range_dismissal" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_c33b20ae4dd6d648795a815764" ON "sales_plan_range_dismissal" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_range_dismissal_change" ON "sales_plan_range_dismissal" ("planId", "changeUuid")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "sales_plan_range_dismissal"`);
    }
}
