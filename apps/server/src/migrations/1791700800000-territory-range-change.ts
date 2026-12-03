import { MigrationInterface, QueryRunner } from 'typeorm';

// Range changes that took pairs away from a primary territory, and the ones a plan version acknowledged.
export class TerritoryRangeChange1791700800000 implements MigrationInterface {
    name = 'TerritoryRangeChange1791700800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_range_change" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "territoryId" integer NOT NULL, "channelId" integer NOT NULL, "effectiveFrom" date NOT NULL, "pairs" integer NOT NULL, "counterpartyIds" integer array NOT NULL, "productIds" integer array NOT NULL, CONSTRAINT "PK_5e4e7035fca115a25b83c5058c7" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_59ebb0c6c82ce6a82ff44e7ee1" ON "territory_range_change" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_range_change_channel" ON "territory_range_change" ("channelId", "createdAt")`,
        );
        await queryRunner.query(
            `ALTER TABLE "sales_plan_version" ADD "acknowledgedRangeChanges" jsonb NOT NULL DEFAULT '[]'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "sales_plan_version" DROP COLUMN "acknowledgedRangeChanges"`,
        );
        await queryRunner.query(`DROP TABLE "territory_range_change"`);
    }
}
