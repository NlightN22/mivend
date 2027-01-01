import { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = ['contract_document', 'special_terms_form', 'rebate_agreement_document'];

// Whether a printed document used the default body or an approved upload; additive, null for earlier prints.
export class PrintedBodySource1791895000000 implements MigrationInterface {
    name = 'PrintedBodySource1791895000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of TABLES) {
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "bodySource" character varying`,
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of TABLES) {
            await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "bodySource"`);
        }
    }
}
