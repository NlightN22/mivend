import { MigrationInterface, QueryRunner } from 'typeorm';

// #470: the partner and its dated counterparty links; the exclusion constraint forbids overlapping periods.
export class Partners1791804000000 implements MigrationInterface {
    name = 'Partners1791804000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_partner" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "name" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'active', "responsibleAdministratorId" character varying, CONSTRAINT "CHK_partner_status" CHECK ("status" IN ('active', 'inactive')), CONSTRAINT "PK_partner" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_1052eb4c2512ec0af8076960de" ON "partner" ("uuid")`,
        );
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_partner_number" ON "partner" ("number")`);
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_responsible" ON "partner" ("responsibleAdministratorId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner_counterparty" ("id" SERIAL NOT NULL, "partnerId" integer NOT NULL, "counterpartyId" integer NOT NULL, "validFrom" date NOT NULL, "validTo" date, "createdByAdministratorId" character varying, CONSTRAINT "PK_partner_counterparty" PRIMARY KEY ("id"), CONSTRAINT "EXC_partner_counterparty_overlap" EXCLUDE USING gist ("counterpartyId" WITH =, daterange("validFrom", "validTo") WITH &&))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_partner_counterparty_partner" ON "partner_counterparty" ("partnerId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_counterparty_open" ON "partner_counterparty" ("counterpartyId") WHERE "validTo" IS NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "partner_counterparty"`);
        await queryRunner.query(`DROP TABLE "partner"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_partner"`);
    }
}
