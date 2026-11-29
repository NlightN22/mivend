import { MigrationInterface, QueryRunner } from 'typeorm';

// KPI definitions with filters over dated slice sets; the brand level of the plan tree is gone (#432).
export class SalesPlanKpis1791616200000 implements MigrationInterface {
    name = 'SalesPlanKpis1791616200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_slice_set" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "code" character varying NOT NULL,
                "name" character varying NOT NULL,
                "dimension" character varying NOT NULL,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_0336b4cb68bf2b1b647415baecc" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_48e3143325f12b92a1b8035507" ON "sales_slice_set" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_slice_set_code" ON "sales_slice_set" ("code")`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_slice_set_member" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "setId" integer NOT NULL,
                "subjectId" character varying NOT NULL,
                "validFrom" date NOT NULL,
                "validTo" date,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_325f9d9cc07dd7f99779eeb6388" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_a57be7a5d477977bbdb50b588e" ON "sales_slice_set_member" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_slice_set_member_start" ON "sales_slice_set_member" ("setId", "subjectId", "validFrom")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_slice_set_member_set" ON "sales_slice_set_member" ("setId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "sales_plan_metric"
                ADD "unit" character varying NOT NULL DEFAULT 'money',
                ADD "factFilters" jsonb NOT NULL DEFAULT '[]',
                ADD "validFrom" date,
                ADD "validTo" date,
                ADD "active" boolean NOT NULL DEFAULT true`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "sales_plan_metric" DROP COLUMN "active", DROP COLUMN "validTo", DROP COLUMN "validFrom", DROP COLUMN "factFilters", DROP COLUMN "unit"`,
        );
        await queryRunner.query(`DROP TABLE "sales_slice_set_member"`);
        await queryRunner.query(`DROP TABLE "sales_slice_set"`);
    }
}
