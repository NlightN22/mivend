import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

export class RebateSettlementReview1791808200000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `ALTER TABLE "rebate_settlement" ADD "adjustmentAmount" bigint NOT NULL DEFAULT '0', ADD "revision" integer NOT NULL DEFAULT '0', ADD "reviewNote" character varying, ADD "reviewedByUserId" integer, ADD "reviewedAt" TIMESTAMP`,
        );
        await run(
            `CREATE TABLE "rebate_settlement_adjustment" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "settlementUuid" uuid NOT NULL, "amount" bigint NOT NULL, "reason" character varying NOT NULL, "createdByUserId" integer, CONSTRAINT "PK_rebate_settlement_adjustment" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_adjustment_uuid" ON "rebate_settlement_adjustment" ("uuid")`,
        );
        await run(
            `CREATE INDEX "IDX_rebate_settlement_adjustment_settlement" ON "rebate_settlement_adjustment" ("settlementUuid")`,
        );
        // What has already left for the ERP is past the financial check.
        await run(
            `UPDATE "rebate_settlement" s SET "status" = 'confirmed' WHERE s."erpTransferStatus" <> 'not_sent' OR EXISTS (
                SELECT 1 FROM "integration_outbox" o WHERE o.event_type = 'rebate-settlement.ready'
                   AND o.payload ->> 'settlementUuid' = s.uuid::text AND o.status IN ('pending', 'published', 'failed'))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_settlement_adjustment"`);
        await queryRunner.query(
            `ALTER TABLE "rebate_settlement" DROP COLUMN "adjustmentAmount", DROP COLUMN "revision", DROP COLUMN "reviewNote", DROP COLUMN "reviewedByUserId", DROP COLUMN "reviewedAt"`,
        );
    }
}
