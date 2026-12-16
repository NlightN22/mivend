import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

export class RebateOverlapPolicy1791809500000 implements MigrationInterface {
    name = 'RebateOverlapPolicy1791809500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(`CREATE SEQUENCE IF NOT EXISTS "mivend_number_seq_rebate_overlap" START 1`);
        await run(
            `CREATE TABLE "rebate_overlap_approval" (${STAMPS}, "uuid" uuid NOT NULL, "id" SERIAL NOT NULL, "number" character varying NOT NULL, "partnerUuid" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'approval', "mode" character varying NOT NULL, "capPercent" numeric(9,4), "priority" jsonb NOT NULL, "items" jsonb NOT NULL, "currency" character varying NOT NULL, "totalPayout" bigint, "approvalRequestId" character varying, "createdByUserId" integer, CONSTRAINT "PK_rebate_overlap_approval" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_b88464c3e5fb11f5e8bfb8c2cf" ON "rebate_overlap_approval" ("uuid")`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_overlap_approval_number" ON "rebate_overlap_approval" ("number")`,
        );
        await run(
            `CREATE INDEX "IDX_rebate_overlap_approval_partner" ON "rebate_overlap_approval" ("partnerUuid", "status")`,
        );
        await run(`ALTER TABLE "rebate_accrual_slice" ADD "overlapTrace" jsonb`);
        await run(`ALTER TABLE "rebate_settlement" ADD "overlapTrace" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_settlement" DROP COLUMN "overlapTrace"`);
        await queryRunner.query(`ALTER TABLE "rebate_accrual_slice" DROP COLUMN "overlapTrace"`);
        await queryRunner.query(`DROP TABLE "rebate_overlap_approval"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "mivend_number_seq_rebate_overlap"`);
    }
}
