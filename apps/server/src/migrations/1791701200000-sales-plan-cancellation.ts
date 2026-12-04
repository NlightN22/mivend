import { MigrationInterface, QueryRunner } from 'typeorm';

// Cancellation of an approved sales plan: the request, its number sequence and the approvals outbox.
export class SalesPlanCancellation1791701200000 implements MigrationInterface {
    name = 'SalesPlanCancellation1791701200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_sales_plan_cancellation" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "sales_plan_cancellation" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "number" character varying NOT NULL, "planId" integer NOT NULL, "versionId" integer NOT NULL, "revision" integer NOT NULL, "reason" text NOT NULL, "status" character varying NOT NULL, "initiatorAdministratorId" character varying NOT NULL, "decidedAt" TIMESTAMP, "decidedBy" character varying, "comment" text, "auto" boolean NOT NULL DEFAULT false, "id" SERIAL NOT NULL, CONSTRAINT "PK_032da772fbbb65ba325841df29b" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_292a56a81d6f46f3ce096f8fa0" ON "sales_plan_cancellation" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_cancellation_number" ON "sales_plan_cancellation" ("number")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_cancellation_revision" ON "sales_plan_cancellation" ("versionId", "revision")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_sales_plan_cancellation_one_open" ON "sales_plan_cancellation" ("versionId") WHERE "status" = 'pending'`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_sales_plan_cancellation_plan" ON "sales_plan_cancellation" ("planId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_plan_cancel_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "cancellationId" integer NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, "id" SERIAL NOT NULL, CONSTRAINT "PK_fadfecf08b9477d31f17af55efb" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_bdb3ac0b38b9b3f254b227a1fb" ON "external_plan_cancel_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_plan_cancel_request_cancellation" ON "external_plan_cancel_request" ("cancellationId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_plan_cancel_request_document" ON "external_plan_cancel_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_plan_cancel_request_sweep" ON "external_plan_cancel_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_plan_cancel_request_approval_id" ON "external_plan_cancel_request" ("approvalId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_plan_cancel_request"`);
        await queryRunner.query(`DROP TABLE "sales_plan_cancellation"`);
        await queryRunner.query(
            `DROP SEQUENCE IF EXISTS "mivend_number_seq_sales_plan_cancellation"`,
        );
    }
}
