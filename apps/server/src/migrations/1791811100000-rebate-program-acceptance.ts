import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// A1: acceptance of the terms of a mass rebate program; additive, existing programs do not ask for it.
export class RebateProgramAcceptance1791811100000 implements MigrationInterface {
    name = 'RebateProgramAcceptance1791811100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_rebate_acceptance" START 1`);
        await run(
            `ALTER TABLE "rebate_program" ADD "requiresAcceptance" boolean NOT NULL DEFAULT false`,
        );
        await run(
            `CREATE TABLE "rebate_program_acceptance" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "programUuid" uuid NOT NULL, "termsVersion" integer NOT NULL, "partnerUuid" uuid NOT NULL, "channel" character varying NOT NULL, "acceptedByCustomerId" integer, "acceptedByUserId" integer, "acceptedByName" character varying NOT NULL, "acceptedAt" TIMESTAMP NOT NULL, "note" character varying, CONSTRAINT "PK_rebate_program_acceptance" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_d190d7e20f452de1e6e53be987" ON "rebate_program_acceptance" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_program_acceptance_number" ON "rebate_program_acceptance" ("number")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_program_acceptance_terms" ON "rebate_program_acceptance" ("programUuid", "partnerUuid", "termsVersion")`,
        );
        await run(
            `CREATE INDEX "IDX_rebate_program_acceptance_partner" ON "rebate_program_acceptance" ("partnerUuid")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_program_acceptance"`);
        await queryRunner.query(`ALTER TABLE "rebate_program" DROP COLUMN "requiresAcceptance"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_rebate_acceptance"`);
    }
}
