import { MigrationInterface, QueryRunner } from 'typeorm';

// #547: a print template body per kind and language; the existing bodies are the Russian ones.
export class DocumentTemplateLanguage1791881000000 implements MigrationInterface {
    name = 'DocumentTemplateLanguage1791881000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `ALTER TABLE "document_template" ADD COLUMN IF NOT EXISTS "language" character varying(8) NOT NULL DEFAULT 'ru'`,
        );
        await run(`DROP INDEX IF EXISTS "IDX_document_template_kind"`);
        await run(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_document_template_kind_language" ON "document_template" ("kind", "language")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`DELETE FROM "document_template" WHERE "language" <> 'ru'`);
        await run(`DROP INDEX IF EXISTS "IDX_document_template_kind_language"`);
        await run(
            `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_document_template_kind" ON "document_template" ("kind")`,
        );
        await run(`ALTER TABLE "document_template" DROP COLUMN IF EXISTS "language"`);
    }
}
