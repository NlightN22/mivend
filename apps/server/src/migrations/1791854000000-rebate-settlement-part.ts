import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateSettlementPart1791854000000 implements MigrationInterface {
    name = 'RebateSettlementPart1791854000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "rebate_settlement_part" ("createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "uuid" uuid NOT NULL, "settlementUuid" uuid NOT NULL, "organizationId" character varying NOT NULL, "number" character varying NOT NULL, "amount" bigint NOT NULL, "erpTransferStatus" character varying NOT NULL DEFAULT 'not_sent', "erpId" character varying, "erpTransferNote" character varying, "id" SERIAL NOT NULL, CONSTRAINT "PK_rebate_settlement_part" PRIMARY KEY ("id"))`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_part_uuid" ON "rebate_settlement_part" ("uuid")`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_rebate_settlement_part_org" ON "rebate_settlement_part" ("settlementUuid", "organizationId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "rebate_settlement_part"`);
    }
}
