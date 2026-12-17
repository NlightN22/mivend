import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// #484: signed documents of an object on a contract (subject of a contract file) and the rule table; additive, rows are seeded at start by the owning plugin.
export class SignedDocuments1791810700000 implements MigrationInterface {
    name = 'SignedDocuments1791810700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `ALTER TABLE "contract_file" ADD COLUMN "subjectType" character varying, ADD COLUMN "subjectUuid" uuid`,
        );
        await run(
            `CREATE INDEX "IDX_contract_file_subject" ON "contract_file" ("subjectUuid") WHERE "subjectUuid" IS NOT NULL`,
        );
        await run(
            `CREATE TABLE "required_signed_document" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "objectType" character varying NOT NULL, "fileKind" character varying NOT NULL, CONSTRAINT "PK_required_signed_document" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_e58a64464e108295d25eada739" ON "required_signed_document" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_required_signed_document_rule" ON "required_signed_document" ("objectType", "fileKind")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "required_signed_document"`);
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_contract_file_subject"`);
        await queryRunner.query(
            `ALTER TABLE "contract_file" DROP COLUMN IF EXISTS "subjectUuid", DROP COLUMN IF EXISTS "subjectType"`,
        );
    }
}
