import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

// #484: rebate templates, agreements, accrual slices and settlements (ADR-010 stage 2a); additive, no data.
export class RebateAgreement1791805600000 implements MigrationInterface {
    name = 'RebateAgreement1791805600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_rebate_agreement" START 1`);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_rebate_settlement" START 1`);
        await run(
            `CREATE TABLE "rebate_template" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "key" character varying NOT NULL, "version" integer NOT NULL DEFAULT '1', "nameKey" character varying NOT NULL, "definition" jsonb NOT NULL, "status" character varying NOT NULL DEFAULT 'draft', CONSTRAINT "PK_rebate_template" PRIMARY KEY ("id"))`,
        );
        await run(`CREATE UNIQUE INDEX "IDX_rebate_template_uuid" ON "rebate_template" ("uuid")`);
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_template_key_version" ON "rebate_template" ("key", "version")`,
        );
        await run(
            `CREATE TABLE "rebate_agreement" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "version" integer NOT NULL DEFAULT '1', "partnerUuid" uuid NOT NULL, "currency" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'draft', "templateUuid" uuid NOT NULL, "templateVersion" integer NOT NULL, "periodFrom" date NOT NULL, "periodTo" date NOT NULL, "settlementInterval" character varying NOT NULL, "scopeUuid" uuid, "metric" character varying NOT NULL, "scale" jsonb NOT NULL, "limitAmount" bigint, "goalCommitmentUuid" uuid, "goalAmount" bigint, "approvalRequestId" character varying, "publishedToClient" boolean NOT NULL DEFAULT false, "createdByUserId" integer, CONSTRAINT "PK_rebate_agreement" PRIMARY KEY ("id"))`,
        );
        await run(`CREATE UNIQUE INDEX "IDX_rebate_agreement_uuid" ON "rebate_agreement" ("uuid")`);
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_agreement_number" ON "rebate_agreement" ("number")`,
        );
        await run(
            `CREATE INDEX "IDX_rebate_agreement_partner" ON "rebate_agreement" ("partnerUuid", "status")`,
        );
        await run(
            `CREATE TABLE "rebate_accrual_slice" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "agreementUuid" uuid NOT NULL, "agreementVersion" integer NOT NULL, "sliceFrom" date NOT NULL, "sliceTo" date NOT NULL, "kind" character varying NOT NULL DEFAULT 'accrual', "correctsSliceUuid" uuid, "factBase" bigint NOT NULL, "ratePercent" numeric(9,4) NOT NULL, "amountAccrued" bigint NOT NULL, "factDataDate" TIMESTAMP NOT NULL, "settlementUuid" uuid, CONSTRAINT "PK_rebate_accrual_slice" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_accrual_slice_uuid" ON "rebate_accrual_slice" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_accrual_slice_period" ON "rebate_accrual_slice" ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", "kind")`,
        );
        await run(
            `CREATE TABLE "rebate_settlement" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "agreementUuid" uuid NOT NULL, "agreementVersion" integer NOT NULL, "periodFrom" date NOT NULL, "periodTo" date NOT NULL, "factBase" bigint NOT NULL, "ratePercent" numeric(9,4) NOT NULL, "settledBefore" bigint NOT NULL, "amount" bigint NOT NULL, "status" character varying NOT NULL DEFAULT 'created', "erpTransferStatus" character varying NOT NULL DEFAULT 'not_sent', "erpId" character varying, "erpTransferNote" character varying, "correctsSettlementUuid" uuid, CONSTRAINT "PK_rebate_settlement" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_uuid" ON "rebate_settlement" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_number" ON "rebate_settlement" ("number")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_period" ON "rebate_settlement" ("agreementUuid", "periodFrom", "periodTo")`,
        );
        await run(
            `CREATE INDEX "IDX_integration_outbox_rebate_settlement" ON "integration_outbox" ((payload ->> 'settlementUuid')) WHERE event_type = 'rebate-settlement.ready'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_integration_outbox_rebate_settlement"`);
        for (const table of [
            'rebate_settlement',
            'rebate_accrual_slice',
            'rebate_agreement',
            'rebate_template',
        ]) {
            await queryRunner.query(`DROP TABLE "${table}"`);
        }
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_rebate_settlement"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_rebate_agreement"`);
    }
}
