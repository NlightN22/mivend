import { MigrationInterface, QueryRunner } from 'typeorm';

// Product territories: type and member kind, product rules, the derived range and the uniqueness slices (#446).
export class TerritoryProductRanges1791619000000 implements MigrationInterface {
    name = 'TerritoryProductRanges1791619000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);
        await queryRunner.query(
            `ALTER TABLE "territory" ADD "type" character varying NOT NULL DEFAULT 'primary'`,
        );
        await queryRunner.query(
            `ALTER TABLE "territory_member" ADD "kind" character varying NOT NULL DEFAULT 'primary'`,
        );
        await queryRunner.query(`DROP INDEX "IDX_territory_member_open"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_member_open" ON "territory_member" ("counterpartyId", "channelId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_product_rule" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "territoryId" integer NOT NULL, "exclude" boolean NOT NULL DEFAULT false, "validFrom" date NOT NULL, "validTo" date, "filter" jsonb NOT NULL, CONSTRAINT "PK_a5c3fd55f37c33e7e0502fb6198" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_cff6ee34c7c7278a1dc5a2bedc" ON "territory_product_rule" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_product_rule_territory" ON "territory_product_rule" ("territoryId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_product_range" ("id" SERIAL NOT NULL, "territoryId" integer NOT NULL, "productId" integer NOT NULL, "validFrom" date NOT NULL, "validTo" date, CONSTRAINT "PK_ef3cafde3feac55a5e9fc428300" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_product_range_start" ON "territory_product_range" ("territoryId", "productId", "validFrom")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_product_range_product" ON "territory_product_range" ("productId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_counterparty_product" ("id" SERIAL NOT NULL, "counterpartyId" integer NOT NULL, "channelId" integer NOT NULL, "productId" integer NOT NULL, "territoryId" integer NOT NULL, "validFrom" date NOT NULL, "validTo" date, CONSTRAINT "PK_4ed72ac1e2f966f3a9ee479866b" PRIMARY KEY ("id"), CONSTRAINT "EXC_territory_counterparty_product_overlap" EXCLUDE USING gist ("counterpartyId" WITH =, "channelId" WITH =, "productId" WITH =, daterange("validFrom", "validTo") WITH &&))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_counterparty_product_territory" ON "territory_counterparty_product" ("territoryId", "counterpartyId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_counterparty_product"`);
        await queryRunner.query(`DROP TABLE "territory_product_range"`);
        await queryRunner.query(`DROP TABLE "territory_product_rule"`);
        await queryRunner.query(`DROP INDEX "IDX_territory_member_open"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_member_open" ON "territory_member" ("counterpartyId", "channelId") WHERE "validTo" IS NULL`,
        );
        await queryRunner.query(`ALTER TABLE "territory_member" DROP COLUMN "kind"`);
        await queryRunner.query(`ALTER TABLE "territory" DROP COLUMN "type"`);
    }
}
