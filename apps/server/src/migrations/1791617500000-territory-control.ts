import { MigrationInterface, QueryRunner } from 'typeorm';

// The ERP groups and channels the coverage control watches; an empty table means nothing is watched.
export class TerritoryControl1791617500000 implements MigrationInterface {
    name = 'TerritoryControl1791617500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_control" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "groupErpId" character varying NOT NULL, "channelId" integer NOT NULL, CONSTRAINT "PK_6d8d5237f2cbdeeb029a8c10dc0" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_11e7c331f5d8eb300af2395f41" ON "territory_control" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_control_pair" ON "territory_control" ("groupErpId", "channelId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_control"`);
    }
}
