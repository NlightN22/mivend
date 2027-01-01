import { MigrationInterface, QueryRunner } from 'typeorm';

// The outbox row of the reminder sent to Work before the signed-copy check starts blocking (#548 B3); additive.
export class SignedCopyNoticeTask1791903200000 implements MigrationInterface {
    name = 'SignedCopyNoticeTask1791903200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_signed_copy_notice_task" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "ownerErpId" character varying NOT NULL, "blockFrom" date NOT NULL, "businessKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "closedOutcome" character varying, "revision" integer NOT NULL DEFAULT '0', "sendStatus" character varying NOT NULL DEFAULT 'idle', "pendingBody" jsonb, "pendingHash" character varying, "pendingCloses" boolean NOT NULL DEFAULT false, "idempotencyKey" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "plannerRequeues" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "lastSentAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_external_signed_copy_notice_task" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_f7b18cc577eb0bbf84c40061d4" ON "external_signed_copy_notice_task" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_signed_copy_notice_task_key" ON "external_signed_copy_notice_task" ("businessKey")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_signed_copy_notice_task_sweep" ON "external_signed_copy_notice_task" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_signed_copy_notice_task"`);
    }
}
