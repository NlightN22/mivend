import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// #484: print templates (one active body per kind) and the documents issued from them for a rebate agreement; additive, no data.
export class DocumentTemplates1791811000000 implements MigrationInterface {
    name = 'DocumentTemplates1791811000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `CREATE TABLE "document_template" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "kind" character varying NOT NULL, "fileKey" character varying NOT NULL, "fileName" character varying NOT NULL, "bodySha256" character varying(64) NOT NULL, "approved" boolean NOT NULL DEFAULT false, "approvedByName" character varying, "approvedAt" TIMESTAMP, "uploadedByName" character varying NOT NULL, "uploadedAt" TIMESTAMP NOT NULL, CONSTRAINT "PK_document_template" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_baf84c03e3a70d0c5d90da1925" ON "document_template" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_document_template_kind" ON "document_template" ("kind")`,
        );
        await run(
            `CREATE TABLE "rebate_agreement_document" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "agreementUuid" uuid NOT NULL, "templateKind" character varying NOT NULL, "fileKey" character varying NOT NULL, "issuedAt" TIMESTAMP NOT NULL, "issuedByName" character varying NOT NULL, "organizationName" character varying, CONSTRAINT "PK_rebate_agreement_document" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_75a6410cb8aedf9c64d88a97a6" ON "rebate_agreement_document" ("uuid")`,
        );
        await run(
            `CREATE INDEX "IDX_rebate_agreement_document_agreement" ON "rebate_agreement_document" ("agreementUuid", "issuedAt")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "rebate_agreement_document"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "document_template"`);
    }
}
