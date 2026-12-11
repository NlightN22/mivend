import { MigrationInterface, QueryRunner } from 'typeorm';

// #469: the recorded decision on an unreachable commitment and the outbox of its external decision task; additive.
export class CommitmentDecision1791805000000 implements MigrationInterface {
    name = 'CommitmentDecision1791805000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "contract_commitment_fact" ADD "decisionResolution" character varying, ADD "decisionReason" text, ADD "decidedAt" TIMESTAMP, ADD "decidedByUserId" integer`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_commitment_decision_task" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "commitmentUuid" uuid NOT NULL, "commitmentId" integer NOT NULL, "ownerErpId" character varying NOT NULL, "businessKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'open', "closedOutcome" character varying, "revision" integer NOT NULL DEFAULT '0', "sendStatus" character varying NOT NULL DEFAULT 'idle', "pendingBody" jsonb, "pendingHash" character varying, "pendingCloses" boolean NOT NULL DEFAULT false, "idempotencyKey" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "plannerRequeues" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "lastSentAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_external_commitment_decision_task" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_commitment_decision_task_uuid" ON "external_commitment_decision_task" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_commitment_decision_task_key" ON "external_commitment_decision_task" ("businessKey")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_commitment_decision_task_commitment" ON "external_commitment_decision_task" ("commitmentUuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_commitment_decision_task_sweep" ON "external_commitment_decision_task" ("nextRetryAt") WHERE "sendStatus" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_commitment_decision_task"`);
        await queryRunner.query(
            `ALTER TABLE "contract_commitment_fact" DROP COLUMN "decisionResolution", DROP COLUMN "decisionReason", DROP COLUMN "decidedAt", DROP COLUMN "decidedByUserId"`,
        );
    }
}
