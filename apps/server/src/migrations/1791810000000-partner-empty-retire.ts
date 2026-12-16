import { MigrationInterface, QueryRunner } from 'typeorm';

const OPS = `'move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync', 'credit-init', 'credit-change', 'close-inactive'`;

// #330: a partner left without an open counterparty is deactivated or gets a task; the task rows are the outbox to the task service.
export class PartnerEmptyRetire1791810000000 implements MigrationInterface {
    name = 'PartnerEmptyRetire1791810000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN (${OPS}, 'retire-empty', 'reactivate-linked'))`,
        );
        await queryRunner.query(`CREATE TABLE "external_partner_empty_task" (
            "id" SERIAL NOT NULL,
            "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
            "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
            "uuid" uuid NOT NULL,
            "partnerUuid" uuid NOT NULL,
            "businessKey" character varying NOT NULL,
            "status" character varying NOT NULL DEFAULT 'open',
            "closedOutcome" character varying,
            "resolution" character varying,
            "revision" integer NOT NULL DEFAULT 0,
            "sendStatus" character varying NOT NULL DEFAULT 'idle',
            "pendingBody" jsonb,
            "pendingCloses" boolean NOT NULL DEFAULT false,
            "bodyHash" character varying,
            "idempotencyKey" character varying,
            "httpStatus" integer,
            "lastError" text,
            "retryCount" integer NOT NULL DEFAULT 0,
            "nextRetryAt" TIMESTAMP WITH TIME ZONE,
            "firstFailedAt" TIMESTAMP WITH TIME ZONE,
            "lastSentAt" TIMESTAMP WITH TIME ZONE,
            CONSTRAINT "PK_external_partner_empty_task" PRIMARY KEY ("id"))`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_partner_empty_task_uuid" ON "external_partner_empty_task" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_partner_empty_task_key" ON "external_partner_empty_task" ("businessKey")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_partner_empty_task_open" ON "external_partner_empty_task" ("partnerUuid") WHERE "status" = 'open'`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_partner_empty_task_sweep" ON "external_partner_empty_task" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_partner_empty_task"`);
        await queryRunner.query(
            `DELETE FROM "partner_structure_log" WHERE "operation" IN ('retire-empty', 'reactivate-linked')`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN (${OPS}))`,
        );
    }
}
