import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// #486: mass rebate program and its participations (ADR-010 stage 3); additive, no data.
export class RebateProgram1791806400000 implements MigrationInterface {
    name = 'RebateProgram1791806400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_rebate_program" START 1`);
        await run(
            `CREATE TABLE "rebate_program" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "version" integer NOT NULL DEFAULT '1', "status" character varying NOT NULL DEFAULT 'draft', "templateUuid" uuid NOT NULL, "templateVersion" integer NOT NULL, "currency" character varying NOT NULL, "periodFrom" date NOT NULL, "periodTo" date NOT NULL, "settlementInterval" character varying NOT NULL, "metric" character varying NOT NULL, "scale" jsonb NOT NULL, "limitPerParticipant" bigint, "limitProgram" bigint, "goalKind" character varying NOT NULL DEFAULT 'threshold', "goalAmount" bigint, "basePeriodFrom" date, "basePeriodTo" date, "zeroBaseAllowed" boolean NOT NULL DEFAULT false, "budgetPolicy" character varying NOT NULL, "createdByUserId" integer, CONSTRAINT "PK_rebate_program" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_288730a31cd15729136680e2f7" ON "rebate_program" ("uuid")`,
        );
        await run(`CREATE UNIQUE INDEX "IDX_rebate_program_number" ON "rebate_program" ("number")`);
        await run(`CREATE INDEX "IDX_rebate_program_status" ON "rebate_program" ("status")`);
        await run(
            `CREATE TABLE "rebate_program_participation" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "programUuid" uuid NOT NULL, "programVersion" integer NOT NULL, "partnerUuid" uuid NOT NULL, "baseAmount" bigint, "goalAmount" bigint, "commitmentUuid" uuid, "joiningMode" character varying NOT NULL, "joinedAt" TIMESTAMP NOT NULL, "status" character varying NOT NULL DEFAULT 'joined', "exitedOn" date, "joinedByUserId" integer, CONSTRAINT "PK_rebate_program_participation" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_a8ce868ce56805fba419d4208a" ON "rebate_program_participation" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_program_participation_partner" ON "rebate_program_participation" ("programUuid", "partnerUuid")`,
        );
        await run(
            `CREATE INDEX "IDX_rebate_program_participation_by_partner" ON "rebate_program_participation" ("partnerUuid")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_program_participation"`);
        await queryRunner.query(`DROP TABLE "rebate_program"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_rebate_program"`);
    }
}
