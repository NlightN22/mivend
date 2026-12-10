import { MigrationInterface, QueryRunner } from 'typeorm';

// #469: contract credit limit change through the approvals service, partner caps and the unconfirmed-credit marker.
export class ContractLimitChange1791804400000 implements MigrationInterface {
    name = 'ContractLimitChange1791804400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "contract" ADD "creditChangeVersion" integer`);
        await queryRunner.query(
            `ALTER TABLE "partner" ADD "creditLimitAmount" numeric(18,2), ADD "creditTermDays" integer`,
        );
        await queryRunner.query(
            `CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_contract_limit_change" START 1`,
        );
        await queryRunner.query(
            `CREATE TABLE "contract_limit_change_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "version" integer NOT NULL DEFAULT '1', "status" character varying NOT NULL DEFAULT 'submitted', "counterpartyId" integer NOT NULL, "payload" jsonb NOT NULL, "initiatorErpId" character varying NOT NULL, "approvalId" character varying, "statusReason" character varying(1000), "decidedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_contract_limit_change_request" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_d352929e6de4d7210593579e9f" ON "contract_limit_change_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_limit_change_request_number" ON "contract_limit_change_request" ("number")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_contract_limit_change_request_counterparty" ON "contract_limit_change_request" ("counterpartyId")`,
        );
        await queryRunner.query(
            `CREATE TABLE "contract_limit_change_target" ("id" SERIAL NOT NULL, "requestId" integer NOT NULL, "contractId" integer NOT NULL, "open" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_contract_limit_change_target" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_contract_limit_change_target_request" ON "contract_limit_change_target" ("requestId")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_contract_limit_change_target_open" ON "contract_limit_change_target" ("contractId") WHERE "open"`,
        );
        await queryRunner.query(
            `CREATE TABLE "external_contract_limit_approval_request" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "limitRequestId" integer NOT NULL, "documentUuid" uuid NOT NULL, "documentVersion" integer NOT NULL, "requestBody" jsonb NOT NULL, "idempotencyKey" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "approvalId" character varying, "httpStatus" integer, "lastError" text, "retryCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE, "firstFailedAt" TIMESTAMP WITH TIME ZONE, "sentAt" TIMESTAMP WITH TIME ZONE, "outcome" character varying, "completedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_external_contract_limit_approval_request" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_09c33bf49f4ce45f3004031ae0" ON "external_contract_limit_approval_request" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_external_contract_limit_approval_request_doc" ON "external_contract_limit_approval_request" ("documentUuid", "documentVersion")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_contract_limit_approval_request_approval_id" ON "external_contract_limit_approval_request" ("approvalId")`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_external_contract_limit_approval_request_sweep" ON "external_contract_limit_approval_request" ("nextRetryAt") WHERE "status" IN ('queued', 'sent')`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "external_contract_limit_approval_request"`);
        await queryRunner.query(`DROP TABLE "contract_limit_change_target"`);
        await queryRunner.query(`DROP TABLE "contract_limit_change_request"`);
        await queryRunner.query(
            `DROP SEQUENCE IF EXISTS "mivend_number_seq_contract_limit_change"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner" DROP COLUMN "creditTermDays", DROP COLUMN "creditLimitAmount"`,
        );
        await queryRunner.query(`ALTER TABLE "contract" DROP COLUMN "creditChangeVersion"`);
    }
}
