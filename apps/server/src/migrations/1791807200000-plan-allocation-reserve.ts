import { MigrationInterface, QueryRunner } from 'typeorm';

// #471 P4.3: stored reserve and allocation method per line; the system model may keep a reserve.
export class PlanAllocationReserve1791807200000 implements MigrationInterface {
    name = 'PlanAllocationReserve1791807200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_plan_allocation" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "versionId" integer NOT NULL, "parentLineId" integer NOT NULL, "method" character varying NOT NULL, "historyBasis" character varying, "historyFrom" date, "historyTo" date, "reserveAmount" bigint NOT NULL DEFAULT '0', "id" SERIAL NOT NULL, CONSTRAINT "PK_f056f851987a5f875e25ef7e94a" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_95da245f01367ae19a080422c9" ON "sales_plan_allocation" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_allocation_parent" ON "sales_plan_allocation" ("parentLineId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_allocation_version" ON "sales_plan_allocation" ("versionId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "sales_plan_allocation" ADD CONSTRAINT "FK_sales_plan_allocation_line" FOREIGN KEY ("parentLineId") REFERENCES "sales_plan_line"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "planning_model" ADD "reserveAllowed" boolean NOT NULL DEFAULT false`,
        );
        await queryRunner.query(
            `UPDATE "planning_model" SET "reserveAllowed" = true WHERE "system" = true`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "planning_model" DROP COLUMN "reserveAllowed"`);
        await queryRunner.query(`DROP TABLE "sales_plan_allocation"`);
    }
}
