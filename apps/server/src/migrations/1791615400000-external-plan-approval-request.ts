import { MigrationInterface, QueryRunner } from 'typeorm';

// Outbox of sales plan approval requests, one row per submitted plan version (#420).
export class ExternalPlanApprovalRequest1791615400000 implements MigrationInterface {
    name = 'ExternalPlanApprovalRequest1791615400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_plan_approval_request" (
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "uuid" uuid NOT NULL,
                "versionId" integer NOT NULL,
                "versionUuid" uuid NOT NULL,
                "versionNumber" integer NOT NULL,
                "requestBody" jsonb NOT NULL,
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
                "completedAt" TIMESTAMP WITH TIME ZONE,
                "id" SERIAL NOT NULL,
                CONSTRAINT "PK_56c08ab92b3f835afa81b66ac8d" PRIMARY KEY ("id")
            )`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_55514db21845dcc6919db513b2" ON "external_plan_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_plan_approval_request_version" ON "external_plan_approval_request" ("versionId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_plan_approval_request_approval_id" ON "external_plan_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_plan_approval_request_sweep" ON "external_plan_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_plan_approval_request"`);
    }
}
