import { MigrationInterface, QueryRunner } from 'typeorm';

// Cycle windows of partners and their planning attributes (#471); additive, no existing row is touched.
export class SalesCycleWindows1791891000000 implements MigrationInterface {
    name = 'SalesCycleWindows1791891000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "sales_partner_cycle_window" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "territoryId" integer NOT NULL,
                "partnerUuid" uuid NOT NULL,
                "metric" character varying NOT NULL,
                "startMonth" date NOT NULL,
                "endMonth" date NOT NULL,
                "target" bigint NOT NULL,
                "method" character varying NOT NULL,
                "expectedMonth" date,
                "createdByAdministratorId" character varying NOT NULL,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_090f0456f1f801858021bc3a85e" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_b22400f0b86b57d91eeb1a163d" ON "sales_partner_cycle_window" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_cycle_window_scope" ON "sales_partner_cycle_window" ("territoryId", "partnerUuid", "metric")`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_partner_cycle_window_month" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "windowId" integer NOT NULL,
                "territoryId" integer NOT NULL,
                "partnerUuid" uuid NOT NULL,
                "metric" character varying NOT NULL,
                "month" date NOT NULL,
                "amount" bigint NOT NULL,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_6ca6a79e68bd9a8d6bf85385cf0" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_cycle_window_month_window" ON "sales_partner_cycle_window_month" ("windowId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_cycle_window_month_unique" ON "sales_partner_cycle_window_month" ("territoryId", "partnerUuid", "metric", "month")`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_partner_cycle_profile" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "partnerUuid" uuid NOT NULL,
                "orderCycleMonths" integer,
                "tenderDriven" boolean NOT NULL DEFAULT false,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_4799e299bb499a1722d651cdd8a" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_cycle_profile_partner" ON "sales_partner_cycle_profile" ("partnerUuid")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "sales_partner_cycle_profile"`);
        await queryRunner.query(`DROP TABLE "sales_partner_cycle_window_month"`);
        await queryRunner.query(`DROP TABLE "sales_partner_cycle_window"`);
    }
}
