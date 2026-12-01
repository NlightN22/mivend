import { MigrationInterface, QueryRunner } from 'typeorm';

// A payment term extension filed in the approvals service, and its outbox (#437).
export class CreditTermRequest1791618300000 implements MigrationInterface {
    name = 'CreditTermRequest1791618300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "credit_term_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "version" integer NOT NULL DEFAULT '1', "status" character varying NOT NULL DEFAULT 'submitted', "counterpartyErpId" character varying NOT NULL, "payload" jsonb NOT NULL, "initiatorErpId" character varying NOT NULL, "approvalId" character varying, "statusReason" character varying(1000), "decidedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_b80026c0a58938d20d8336998b3" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_e2e5eae764b03a620f37c0ca31" ON "credit_term_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_credit_term_request_counterparty" ON "credit_term_request" ("counterpartyErpId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_credit_term_approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "termRequestId" integer NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_d12467567fb15b264660e470874" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_0ce116e8e6261a94e46f1109d8" ON "external_credit_term_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_credit_term_approval_request_doc" ON "external_credit_term_approval_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_credit_term_approval_request_approval_id" ON "external_credit_term_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_credit_term_approval_request_sweep" ON "external_credit_term_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_credit_term_approval_request"`);
        await queryRunner.query(`DROP TABLE "credit_term_request"`);
    }
}
