import { MigrationInterface, QueryRunner } from 'typeorm';

// The exchange freshness reads MAX("updatedAt") of the whole ledger on every partner finance view.
export class SettlementBalanceUpdatedAtIndex1791867000000 implements MigrationInterface {
    name = 'SettlementBalanceUpdatedAtIndex1791867000000';

    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "IDX_settlement_balance_updated_at" ON "settlement_balance" ("updatedAt")`,
        );
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_settlement_balance_updated_at"`);
    }
}
