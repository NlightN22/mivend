import { MigrationInterface, QueryRunner } from 'typeorm';

// #471: partner credit figure change through the approvals service; its own log operation, number sequence, request and outbox tables.
export class PartnerCreditChange1791805500000 implements MigrationInterface {
    name = 'PartnerCreditChange1791805500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync', 'credit-init', 'credit-change'))`,
        );
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_partner_credit_change" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "partner_credit_change_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "version" integer NOT NULL DEFAULT '1', "status" character varying NOT NULL DEFAULT 'submitted', "partnerId" integer NOT NULL, "payload" jsonb NOT NULL, "initiatorErpId" character varying NOT NULL, "approvalId" character varying, "statusReason" character varying(1000), "decidedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_partner_credit_change_request" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_bfc6b64d6246c607d282825110" ON "partner_credit_change_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_credit_change_request_number" ON "partner_credit_change_request" ("number")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_partner_credit_change_request_open" ON "partner_credit_change_request" ("partnerId") WHERE "status" = 'submitted'`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_partner_credit_approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "creditRequestId" integer NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_external_partner_credit_approval_request" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_d1fe7f6108aeaed9c3a23c4872" ON "external_partner_credit_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_partner_credit_approval_request_doc" ON "external_partner_credit_approval_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_partner_credit_approval_request_approval_id" ON "external_partner_credit_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_partner_credit_approval_request_sweep" ON "external_partner_credit_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_partner_credit_approval_request"`);
        await queryRunner.query(`DROP TABLE "partner_credit_change_request"`);
        await queryRunner.query(
            `DROP SEQUENCE IF EXISTS "mivend_number_seq_partner_credit_change"`,
        );
        await queryRunner.query(
            `DELETE FROM "partner_structure_log" WHERE "operation" = 'credit-change'`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync', 'credit-init'))`,
        );
    }
}
