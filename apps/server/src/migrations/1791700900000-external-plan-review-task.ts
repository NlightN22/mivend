import { MigrationInterface, QueryRunner } from 'typeorm';

// Outbox and state of the external "review the plan" task per range change (#457).
export class ExternalPlanReviewTask1791700900000 implements MigrationInterface {
    name = 'ExternalPlanReviewTask1791700900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_plan_review_task" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "changeUuid" uuid NOT NULL, "planId" integer NOT NULL, "ownerErpId" character varying NOT NULL, "businessKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "closedOutcome" character varying, "revision" integer NOT NULL DEFAULT '0', "sendStatus" character varying NOT NULL DEFAULT 'idle', "pendingBody" jsonb, "pendingHash" character varying, "pendingCloses" boolean NOT NULL DEFAULT false, "idempotencyKey" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "plannerRequeues" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "lastSentAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_cd5166c91b16ecb599d83aac53e" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_378084824a54920ab954fb0a13" ON "external_plan_review_task" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_plan_review_task_key" ON "external_plan_review_task" ("businessKey")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_plan_review_task_change" ON "external_plan_review_task" ("changeUuid", "planId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_plan_review_task_sweep" ON "external_plan_review_task" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_plan_review_task"`);
    }
}
