import { MigrationInterface, QueryRunner } from 'typeorm';

// #473: head counterparty reference on the ERP mirror; additive.
export class CounterpartyErpHolding1791804100000 implements MigrationInterface {
    name = 'CounterpartyErpHolding1791804100000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "counterparty_erp" ADD "holdingErpId" character varying`,
        );
        await queryRunner.query(
            `ALTER TABLE "counterparty_erp" ADD "holdingName" character varying`,
        );
        await queryRunner.query(
            `CREATE INDEX "IDX_counterparty_erp_holding" ON "counterparty_erp" ("holdingErpId")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_counterparty_erp_holding"`);
        await queryRunner.query(`ALTER TABLE "counterparty_erp" DROP COLUMN "holdingName"`);
        await queryRunner.query(`ALTER TABLE "counterparty_erp" DROP COLUMN "holdingErpId"`);
    }
}
