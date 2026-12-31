import { MigrationInterface, QueryRunner } from 'typeorm';

// #548: what each issued print kept about itself; old rows stay null (printed before the QR).
const TABLES = ['contract_document', 'rebate_agreement_document', 'special_terms_form'];

export class IssuedPrintRecord1791887000000 implements MigrationInterface {
    name = 'IssuedPrintRecord1791887000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of TABLES) {
            await queryRunner.query(
                `ALTER TABLE "${table}" ADD "language" character varying, ADD "bodySha256" character varying(64), ADD "contentSha256" character varying(64)`,
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of TABLES) {
            await queryRunner.query(
                `ALTER TABLE "${table}" DROP COLUMN "contentSha256", DROP COLUMN "bodySha256", DROP COLUMN "language"`,
            );
        }
    }
}
