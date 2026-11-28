import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExternalApprovals1791613000000 implements MigrationInterface {
    name = 'ExternalApprovals1791613000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_external_approval" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_approval_request" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "number" character varying NOT NULL,
                "orderId" integer NOT NULL,
                "orderUuid" uuid NOT NULL,
                "approvalType" character varying NOT NULL,
                "version" integer NOT NULL,
                "bodyHash" character varying NOT NULL,
                "idempotencyKey" uuid NOT NULL,
                "status" character varying NOT NULL DEFAULT 'queued',
                "approvalId" character varying,
                "httpStatus" integer,
                "lastError" text,
                "retryCount" integer NOT NULL DEFAULT 0,
                "nextRetryAt" TIMESTAMP WITH TIME ZONE,
                "firstFailedAt" TIMESTAMP WITH TIME ZONE,
                "sentAt" TIMESTAMP WITH TIME ZONE,
                "outcome" character varying,
                "outcomeReason" text,
                "completedAt" TIMESTAMP WITH TIME ZONE,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_external_approval_request" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_approval_request_uuid" ON "external_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_approval_request_number" ON "external_approval_request" ("number")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_approval_request_order" ON "external_approval_request" ("orderId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_approval_request_approval_id" ON "external_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_approval_request_doc_version" ON "external_approval_request" ("orderUuid", "approvalType", "version")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_approval_request_sweep" ON "external_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent', 'failed')`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_approval_result" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "eventId" character varying NOT NULL,
                "approvalId" character varying NOT NULL,
                "requestUuid" uuid,
                "eventType" character varying NOT NULL,
                "outcome" character varying NOT NULL,
                "entityVersion" integer,
                "status" character varying NOT NULL,
                "reason" text,
                "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_external_approval_result" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_approval_result_uuid" ON "external_approval_result" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_approval_result_event_id" ON "external_approval_result" ("eventId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_approval_result_approval_id" ON "external_approval_result" ("approvalId")`,
        );
        await queryRunner.query(
            `ALTER TABLE "order" ADD "customFieldsApprovalstate" character varying(255) NOT NULL DEFAULT 'NOT_REQUIRED'`,
        );
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsApprovalreason" text`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsApprovalreason"`);
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsApprovalstate"`);
        await queryRunner.query(`DROP TABLE "external_approval_result"`);
        await queryRunner.query(`DROP TABLE "external_approval_request"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_external_approval"`);
    }
}
