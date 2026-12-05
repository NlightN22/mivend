import { MigrationInterface, QueryRunner } from 'typeorm';

export class TerritoryProductPass1791702100000 implements MigrationInterface {
    name = 'TerritoryProductPass1791702100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_product_control_refresh" ("channelId" integer NOT NULL, "status" character varying NOT NULL, "checkedAt" TIMESTAMP NOT NULL, "changedAt" TIMESTAMP, "changedProducts" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_territory_product_control_refresh" PRIMARY KEY ("channelId"))`,
        );
        await queryRunner.query(
            `CREATE TABLE "territory_product_size" ("id" integer NOT NULL, "totalRows" integer NOT NULL, "countedPairs" integer NOT NULL, "largestTerritoryId" integer, "largestPairs" integer NOT NULL, "measuredAt" TIMESTAMP NOT NULL, CONSTRAINT "PK_territory_product_size" PRIMARY KEY ("id"))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_product_size"`);
        await queryRunner.query(`DROP TABLE "territory_product_control_refresh"`);
    }
}
