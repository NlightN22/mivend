import { MigrationInterface, QueryRunner } from 'typeorm';

// Outbox of territory transfer approval requests, with the cancel call state (#433).
export class ExternalTransferApprovalRequest1791617100000 implements MigrationInterface {
    name = 'ExternalTransferApprovalRequest1791617100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_transfer_approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "transferId" integer NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, "cancelRequestedAt" TIMESTAMP WITH TIME ZONE, "cancelKey" uuid, "cancelSentAt" TIMESTAMP WITH TIME ZONE, "cancelAttempts" integer NOT NULL DEFAULT '0', "cancelNextAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_81987084bfeb5d19b8afd35a7b0" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_6ac3dd45ec11f5c3693f9f00b7" ON "external_transfer_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_transfer_approval_request_doc" ON "external_transfer_approval_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_transfer_approval_request_approval_id" ON "external_transfer_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_transfer_approval_request_sweep" ON "external_transfer_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_transfer_approval_request"`);
    }
}
