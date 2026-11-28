import { MigrationInterface, QueryRunner } from 'typeorm';

// Sales planning skeleton: plans, versions, lines, the measure list and the plan number sequence (#417).
export class SalesPlanSkeleton1791613000000 implements MigrationInterface {
    name = 'SalesPlanSkeleton1791613000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_plan" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "number" character varying NOT NULL, "periodStart" date NOT NULL, "periodEnd" date NOT NULL, "departmentErpId" character varying NOT NULL, "ownerAdministratorId" character varying NOT NULL, "parentPlanId" integer, "effectiveVersionId" integer, "id" SERIAL NOT NULL, CONSTRAINT "PK_bd1fdc4cc43e70189aa406768d7" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_d50dbf0ff076bfcc8ed0073edf" ON "sales_plan" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_parent" ON "sales_plan" ("parentPlanId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_department_period" ON "sales_plan" ("departmentErpId", "periodStart", "periodEnd")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_number" ON "sales_plan" ("number")`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_plan_line" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "versionId" integer NOT NULL, "parentLineId" integer, "kind" character varying NOT NULL, "subjectId" character varying NOT NULL, "metric" character varying NOT NULL, "targetAmount" bigint NOT NULL, "proposalAmount" bigint, "amount" bigint NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_9b0dee2943996a5495439dd5612" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_line_parent" ON "sales_plan_line" ("parentLineId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_line_version" ON "sales_plan_line" ("versionId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_plan_metric" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "code" character varying NOT NULL, "name" character varying NOT NULL, "additive" boolean NOT NULL, "definitionVersion" integer NOT NULL DEFAULT '1', "id" SERIAL NOT NULL, CONSTRAINT "PK_910dfaa299906609e8bd7c7ac0f" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_metric_code" ON "sales_plan_metric" ("code")`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_plan_version" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "planId" integer NOT NULL, "versionNumber" integer NOT NULL, "status" character varying NOT NULL, "basis" character varying NOT NULL, "justification" text, "snapshot" jsonb, "previousVersionId" integer, "createdByAdministratorId" character varying NOT NULL, "submittedAt" TIMESTAMP, "decidedBy" character varying, "decidedAt" TIMESTAMP, "id" SERIAL NOT NULL, CONSTRAINT "PK_2b3d4881d0ea98dc6565c7235c8" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_096f61d2b3cadcfedbf6ba3ccc" ON "sales_plan_version" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_version_one_open" ON "sales_plan_version" ("planId") WHERE "status" IN ('draft', 'submitted')`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_version_one_approved" ON "sales_plan_version" ("planId") WHERE "status" = 'approved'`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_version_revision" ON "sales_plan_version" ("planId", "versionNumber")`,
        );
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_sales_plan" START 1`,
        );
        await queryRunner.query(
            `INSERT INTO "sales_plan_metric" ("code", "name", "additive")
             VALUES ('turnover', 'Turnover', true), ('gross-profit', 'Gross profit', true)`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_sales_plan"`);
        await queryRunner.query(`DROP TABLE "sales_plan_version"`);
        await queryRunner.query(`DROP TABLE "sales_plan_metric"`);
        await queryRunner.query(`DROP TABLE "sales_plan_line"`);
        await queryRunner.query(`DROP TABLE "sales_plan"`);
    }
}
