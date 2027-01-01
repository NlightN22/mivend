import { MigrationInterface, QueryRunner } from 'typeorm';

export class PartnerPrimaryTerritoryResolution1791898000000 implements MigrationInterface {
    name = 'PartnerPrimaryTerritoryResolution1791898000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS "partner_primary_territory_resolution" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "runId" uuid NOT NULL, "runDate" date NOT NULL, "actorAdministratorId" character varying, "partnerId" integer NOT NULL, "keptTerritoryId" integer NOT NULL, "closedTerritoryId" integer NOT NULL, "closedMemberId" integer NOT NULL, "rule" smallint NOT NULL, "degraded" boolean NOT NULL DEFAULT false, "openPrimariesBefore" integer NOT NULL, "openPrimariesAfter" integer NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_fb63ed6e38eb76f68cb105e87d5" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b9c53b66fd9cbe2e1cd49ba8e3" ON "partner_primary_territory_resolution" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_partner_primary_territory_resolution_run" ON "partner_primary_territory_resolution" ("runId", "partnerId")`,
        );
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_partner_primary_territory_resolution_partner" ON "partner_primary_territory_resolution" ("partnerId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "partner_primary_territory_resolution"`);
    }
}
