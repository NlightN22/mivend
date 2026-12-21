import { MigrationInterface, QueryRunner } from 'typeorm';

export class TradingPointApproval1791839000000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "external_trading_point_approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "changeId" integer NOT NULL, "documentUuid" uuid NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, "cancelSentAt" TIMESTAMP WITH TIME ZONE, "cancelNextAt" TIMESTAMP WITH TIME ZONE, "cancelAttempts" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_e48ba4caa0f0dc8e64b807bcbe8" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_65bf374418f231621266bb2b93" ON "external_trading_point_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_trading_point_request_change" ON "external_trading_point_approval_request" ("changeId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_trading_point_request_approval_id" ON "external_trading_point_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_trading_point_request_sweep" ON "external_trading_point_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_trading_point_approval_request"`);
    }
}
