import { MigrationInterface, QueryRunner } from 'typeorm';

// #539: the outbox of the approval request filed for an unfulfilled commitment; additive.
export class CommitmentNonFulfilmentRequest1791873000000 implements MigrationInterface {
    name = 'CommitmentNonFulfilmentRequest1791873000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_commitment_non_fulfilment_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "documentUuid" uuid NOT NULL, "periodEnd" date NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "decisionComment" text, "completedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_b51833868a6e04d06f3e26f8d3f" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_6db92114980d13ee80e5c6ca90" ON "external_commitment_non_fulfilment_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_commitment_non_fulfilment_period" ON "external_commitment_non_fulfilment_request" ("documentUuid", "periodEnd")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_commitment_non_fulfilment_version" ON "external_commitment_non_fulfilment_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_commitment_non_fulfilment_approval_id" ON "external_commitment_non_fulfilment_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_commitment_non_fulfilment_sweep" ON "external_commitment_non_fulfilment_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_commitment_non_fulfilment_request"`);
    }
}
