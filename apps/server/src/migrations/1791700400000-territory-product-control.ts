import { MigrationInterface, QueryRunner } from 'typeorm';

// Controlled product ranges per sales channel: the rules and the range derived from them.
export class TerritoryProductControl1791700400000 implements MigrationInterface {
    name = 'TerritoryProductControl1791700400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_product_control_rule" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "channelId" integer NOT NULL, "exclude" boolean NOT NULL DEFAULT false, "validFrom" date NOT NULL, "validTo" date, "filter" jsonb NOT NULL, CONSTRAINT "PK_ca59e7c77b52389b0255fe782a0" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_dbd2fc916cb5e5adfa07ea8f97" ON "territory_product_control_rule" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_territory_product_control_rule_channel" ON "territory_product_control_rule" ("channelId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_product_control_range" ("id" SERIAL NOT NULL, "channelId" integer NOT NULL, "productId" integer NOT NULL, "validFrom" date NOT NULL, "validTo" date, CONSTRAINT "PK_4fc30b81c5f72ab7c2bd6da3d6e" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_product_control_range_start" ON "territory_product_control_range" ("channelId", "productId", "validFrom")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_product_control_range"`);
        await queryRunner.query(`DROP TABLE "territory_product_control_rule"`);
    }
}
