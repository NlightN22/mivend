import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateProgramGrowth1791824000000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_program" ADD "growth" jsonb`);
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_program" DROP COLUMN "growth"`);
    }
}
