import { MigrationInterface, QueryRunner } from 'typeorm';

const STAMPS = `"createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`;

export class RebateSettlementLines1791809400000 implements MigrationInterface {
    name = 'RebateSettlementLines1791809400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const run = (sql: string): Promise<unknown> => queryRunner.query(sql);
        await run(
            `ALTER TABLE "rebate_settlement" ADD "kind" character varying NOT NULL DEFAULT 'regular', ADD "recalculationVersion" integer NOT NULL DEFAULT '0'`,
        );
        await run(`DROP INDEX "IDX_rebate_settlement_period"`);
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_period" ON "rebate_settlement" ("agreementUuid", "periodFrom", "periodTo") WHERE "kind" = 'regular'`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_recovery" ON "rebate_settlement" ("correctsSettlementUuid", "recalculationVersion") WHERE "kind" = 'recovery'`,
        );
        await run(
            `CREATE TABLE "rebate_settlement_line" (${STAMPS}, "id" SERIAL NOT NULL, "settlementUuid" uuid NOT NULL, "documentId" character varying NOT NULL, "documentType" character varying NOT NULL, "documentDate" date NOT NULL, "documentNumber" character varying, "baseDocumentId" character varying, "productErpId" character varying NOT NULL, "quantity" numeric(18,3), "baseAmount" bigint NOT NULL, "rebateAmount" bigint NOT NULL, CONSTRAINT "PK_rebate_settlement_line" PRIMARY KEY ("id"))`,
        );
        await run(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_line_key" ON "rebate_settlement_line" ("settlementUuid", "documentId", "productErpId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_settlement_line"`);
        await queryRunner.query(`DROP INDEX "IDX_rebate_settlement_recovery"`);
        await queryRunner.query(`DROP INDEX "IDX_rebate_settlement_period"`);
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_period" ON "rebate_settlement" ("agreementUuid", "periodFrom", "periodTo")`,
        );
        await queryRunner.query(
            `ALTER TABLE "rebate_settlement" DROP COLUMN "kind", DROP COLUMN "recalculationVersion"`,
        );
    }
}
