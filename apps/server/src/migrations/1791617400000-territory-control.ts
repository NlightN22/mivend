import { MigrationInterface, QueryRunner } from 'typeorm';

// The ERP groups and channels the coverage control watches; an empty table means nothing is watched.
export class TerritoryControl1791617400000 implements MigrationInterface {
    name = 'TerritoryControl1791617400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "territory_control" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "groupErpId" character varying NOT NULL, "channelId" integer NOT NULL, CONSTRAINT "PK_territory_control" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_control_uuid" ON "territory_control" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_territory_control_pair" ON "territory_control" ("groupErpId", "channelId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "territory_control" ADD CONSTRAINT "FK_territory_control_channel" FOREIGN KEY ("channelId") REFERENCES "sales_channel"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "territory_control"`);
    }
}
