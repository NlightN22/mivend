import { MigrationInterface, QueryRunner } from 'typeorm';

// #484: outbox of rebate agreement approval requests; additive, no data.
export class RebateApprovalRequest1791805650000 implements MigrationInterface {
    name = 'RebateApprovalRequest1791805650000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `CREATE TABLE "external_rebate_agreement_approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, "decisionComment" text, CONSTRAINT "PK_external_rebate_agreement_approval_request" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_07115e2f5d70169ceddbe12c95" ON "external_rebate_agreement_approval_request" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_external_rebate_agreement_approval_request_doc" ON "external_rebate_agreement_approval_request" ("documentUuid", "documentVersion")`,
        );
        await run(
            `CREATE INDEX "IDX_external_rebate_agreement_approval_request_approval_id" ON "external_rebate_agreement_approval_request" ("approvalId")`,
        );
        await run(
            `CREATE INDEX "IDX_external_rebate_agreement_approval_request_sweep" ON "external_rebate_agreement_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_rebate_agreement_approval_request"`);
    }
}
