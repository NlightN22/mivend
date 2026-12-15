import { MigrationInterface, QueryRunner } from 'typeorm';

// Terms on the documents, item counts on the money booked for them.
const TABLES = ['rebate_agreement', 'rebate_program', 'rebate_accrual_slice', 'rebate_settlement'];

export class RebateAssortment1791809150000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of TABLES) {
            await queryRunner.query(`ALTER TABLE ${table} ADD "assortment" jsonb`);
        }
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of TABLES) {
            await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN "assortment"`);
        }
    }
}
