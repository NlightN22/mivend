import { MigrationInterface, QueryRunner } from 'typeorm';

// #546: the outbox of the external commitment warning task; additive.
export class CommitmentWarningTask1791889000000 implements MigrationInterface {
    name = 'CommitmentWarningTask1791889000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_commitment_warning_task" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "commitmentUuid" uuid NOT NULL, "periodEnd" date NOT NULL, "documentUrl" character varying NOT NULL, "sentPercent" numeric(5,1) NOT NULL, "ownerErpId" character varying NOT NULL, "businessKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "closedOutcome" character varying, "revision" integer NOT NULL DEFAULT '0', "sendStatus" character varying NOT NULL DEFAULT 'idle', "pendingBody" jsonb, "pendingHash" character varying, "pendingCloses" boolean NOT NULL DEFAULT false, "idempotencyKey" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "plannerRequeues" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "lastSentAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_cbdabced07ba1994bf3bec49a7e" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_12d537f7017333b386116a0e60" ON "external_commitment_warning_task" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_commitment_warning_task_key" ON "external_commitment_warning_task" ("businessKey")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_commitment_warning_task_commitment" ON "external_commitment_warning_task" ("commitmentUuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_commitment_warning_task_sweep" ON "external_commitment_warning_task" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_commitment_warning_task"`);
    }
}
