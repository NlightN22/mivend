import type { MigrationInterface, QueryRunner } from 'typeorm';

// Rejoining after an exit adds a participation row, so only the rows that are not exited stay unique per partner.
export class RebateRejoin1791821000000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "rebate_program_participation"
                ADD "countedFrom" date, ADD "previousExitDate" date,
                ADD "attempt" integer NOT NULL DEFAULT 1, ADD "rejoinComment" character varying(2000)`,
        );
        await queryRunner.query(`DROP INDEX "IDX_rebate_program_participation_partner"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_program_participation_partner" ON "rebate_program_participation" ("programUuid", "partnerUuid") WHERE status <> 'exited'`,
        );
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_rebate_program_participation_partner"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_program_participation_partner" ON "rebate_program_participation" ("programUuid", "partnerUuid")`,
        );
        await queryRunner.query(
            `ALTER TABLE "rebate_program_participation"
                DROP COLUMN "rejoinComment", DROP COLUMN "attempt",
                DROP COLUMN "previousExitDate", DROP COLUMN "countedFrom"`,
        );
    }
}
