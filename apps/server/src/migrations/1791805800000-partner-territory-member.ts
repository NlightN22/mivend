import { MigrationInterface, QueryRunner } from 'typeorm';

// #471 P3.1: partner-keyed territory membership next to the counterparty members; additive, no data is written.
export class PartnerTerritoryMember1791805800000 implements MigrationInterface {
    name = 'PartnerTerritoryMember1791805800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "partner_territory_member" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "partnerId" integer NOT NULL, "territoryId" integer NOT NULL, "channelId" integer NOT NULL, "kind" character varying NOT NULL DEFAULT 'primary', "validFrom" date NOT NULL, "validTo" date, "id" SERIAL NOT NULL, CONSTRAINT "PK_2a55025d3566fbb58aee0e7e546" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_7fba22390a467296aa60134cb9" ON "partner_territory_member" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_territory_member_territory" ON "partner_territory_member" ("territoryId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_territory_member_partner_channel" ON "partner_territory_member" ("partnerId", "channelId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_territory_member_start" ON "partner_territory_member" ("territoryId", "partnerId", "validFrom")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_territory_member_open" ON "partner_territory_member" ("partnerId", "channelId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner_territory_backfill_log" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "runDay" date NOT NULL, "actorAdministratorId" character varying, "partnerIds" integer array NOT NULL, "memberCount" integer NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_11c752abf31162c6d91e7fdc2b5" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_19f12a1bcd4e5812b65405fdc8" ON "partner_territory_backfill_log" ("uuid")`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_territory_member" ADD CONSTRAINT "FK_c166998e31026d39f3a35228bcb" FOREIGN KEY ("partnerId") REFERENCES "partner"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_territory_member" ADD CONSTRAINT "FK_497f3c17029ee97dca9ecca1bfa" FOREIGN KEY ("territoryId") REFERENCES "territory"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_territory_member" ADD CONSTRAINT "FK_ee1033d9234ece2f5d32c3330f1" FOREIGN KEY ("channelId") REFERENCES "sales_channel"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "partner_territory_backfill_log"`);
        await queryRunner.query(`DROP TABLE "partner_territory_member"`);
    }
}
