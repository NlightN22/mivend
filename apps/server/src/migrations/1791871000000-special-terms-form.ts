import { MigrationInterface, QueryRunner } from 'typeorm';

// #541: the printed paper forms of special terms and their document number sequence; additive, no data.
export class SpecialTermsForm1791871000000 implements MigrationInterface {
    name = 'SpecialTermsForm1791871000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "special_terms_form" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "entryId" integer, "number" character varying NOT NULL, "fileKey" character varying NOT NULL, "issuedAt" TIMESTAMP NOT NULL, "issuedByName" character varying NOT NULL, "id" SERIAL NOT NULL, CONSTRAINT "PK_36e90ebba6c1f3bcacdecdf2e2c" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_1e7c1c34c483d0e9445ae52e51" ON "special_terms_form" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_special_terms_form_entry" ON "special_terms_form" ("entryId", "issuedAt")`,
        );
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_special_terms_form" START 1`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_special_terms_form"`);
        await queryRunner.query(`DROP TABLE "special_terms_form"`);
    }
}
