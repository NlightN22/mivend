import { MigrationInterface, QueryRunner } from 'typeorm';

// #471: the company target given to the heads of territories per KPI; additive.
export class CompanyAssignment1791890000000 implements MigrationInterface {
    name = 'CompanyAssignment1791890000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_plan_company_assignment" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "versionId" integer NOT NULL, "territoryId" integer NOT NULL, "metric" character varying NOT NULL, "amount" bigint NOT NULL, CONSTRAINT "PK_sales_plan_company_assignment" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_70195cb56d5dbf4327b57cb0f3" ON "sales_plan_company_assignment" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_company_assignment_key" ON "sales_plan_company_assignment" ("versionId", "territoryId", "metric")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_company_assignment_territory" ON "sales_plan_company_assignment" ("territoryId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "sales_plan_company_assignment"`);
    }
}
