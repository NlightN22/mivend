import { MigrationInterface, QueryRunner } from 'typeorm';

// #472 slice A: the trading point becomes the site; portal-owned identity and address quality, plus the site links.
export class SiteIdentityAndLinks1791804500000 implements MigrationInterface {
    name = 'SiteIdentityAndLinks1791804500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_site" START 1`);
        await queryRunner.query(`ALTER TABLE "trading_point" ADD "number" character varying`);
        await queryRunner.query(
            `UPDATE "trading_point" t SET "number" = lpad(n.rn::text, 7, '0')
             FROM (SELECT id, row_number() OVER (ORDER BY id) AS rn FROM "trading_point") n
             WHERE t.id = n.id`,
        );
        await queryRunner.query(
            `SELECT setval('mivend_number_seq_site', GREATEST((SELECT count(*) FROM "trading_point"), 1), (SELECT count(*) FROM "trading_point") > 0)`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_trading_point_number" ON "trading_point" ("number") WHERE "number" IS NOT NULL`,
        );
        await queryRunner.query(
            `ALTER TABLE "trading_point" ADD "addressSource" character varying NOT NULL DEFAULT 'erp'`,
        );
        await queryRunner.query(
            `UPDATE "trading_point" SET "addressSource" = 'manual' WHERE "customerOwned" = true`,
        );
        await queryRunner.query(
            `ALTER TABLE "trading_point" ADD CONSTRAINT "CHK_trading_point_address_source" CHECK ("addressSource" IN ('erp', 'geocoded', 'manual', 'legal'))`,
        );
        await queryRunner.query(
            `ALTER TABLE "trading_point" ADD "locationConfirmed" boolean NOT NULL DEFAULT false`,
        );
        await queryRunner.query(`ALTER TABLE "trading_point" ADD "lastCheckedAt" TIMESTAMP`);
        await queryRunner.query(
            `CREATE TABLE "partner_site" ("id" SERIAL NOT NULL, "partnerId" integer NOT NULL, "siteId" integer NOT NULL, "validFrom" date NOT NULL, "validTo" date, "createdByAdministratorId" character varying, CONSTRAINT "PK_partner_site" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_site_partner" ON "partner_site" ("partnerId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_site_site" ON "partner_site" ("siteId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_site_open" ON "partner_site" ("partnerId", "siteId") WHERE "validTo" IS NULL`,
        );
        await queryRunner.query(
            `CREATE TABLE "counterparty_site" ("id" SERIAL NOT NULL, "counterpartyId" integer NOT NULL, "siteId" integer NOT NULL, "createdByAdministratorId" character varying, CONSTRAINT "PK_counterparty_site" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_counterparty_site_pair" ON "counterparty_site" ("counterpartyId", "siteId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_counterparty_site_site" ON "counterparty_site" ("siteId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "counterparty_site"`);
        await queryRunner.query(`DROP TABLE "partner_site"`);
        await queryRunner.query(
            `ALTER TABLE "trading_point" DROP CONSTRAINT "CHK_trading_point_address_source"`,
        );
        await queryRunner.query(`DROP INDEX "IDX_trading_point_number"`);
        await queryRunner.query(
            `ALTER TABLE "trading_point" DROP COLUMN "lastCheckedAt", DROP COLUMN "locationConfirmed", DROP COLUMN "addressSource", DROP COLUMN "number"`,
        );
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_site"`);
    }
}
