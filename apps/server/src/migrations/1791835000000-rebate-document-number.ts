import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateDocumentNumber1791835000000 implements MigrationInterface {
    name = 'RebateDocumentNumber1791835000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_rebate_document" START 1`,
        );
        await queryRunner.query(
            `ALTER TABLE "rebate_agreement_document" ADD "number" character varying, ADD "reportMonth" character varying`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "rebate_agreement_document" DROP COLUMN "reportMonth", DROP COLUMN "number"`,
        );
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_rebate_document"`);
    }
}
