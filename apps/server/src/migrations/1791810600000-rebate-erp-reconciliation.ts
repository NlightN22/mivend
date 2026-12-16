import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateErpReconciliation1791810600000 implements MigrationInterface {
    name = 'RebateErpReconciliation1791810600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE INDEX "IDX_integration_outbox_rebate_settlement" ON "integration_outbox" (("payload" ->> 'settlementUuid'), "id") WHERE "event_type" = 'rebate-settlement.ready'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_integration_outbox_rebate_settlement"`);
    }
}
