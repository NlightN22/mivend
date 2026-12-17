import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateErpReconciliation1791810600000 implements MigrationInterface {
    name = 'RebateErpReconciliation1791810600000';

    // The rebate-agreement migration already made this index without the id column; it is replaced.
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_integration_outbox_rebate_settlement"`);
        await queryRunner.query(
            `CREATE INDEX "IDX_integration_outbox_rebate_settlement" ON "integration_outbox" (("payload" ->> 'settlementUuid'), "id") WHERE "event_type" = 'rebate-settlement.ready'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "IDX_integration_outbox_rebate_settlement"`);
        await queryRunner.query(
            `CREATE INDEX "IDX_integration_outbox_rebate_settlement" ON "integration_outbox" (("payload" ->> 'settlementUuid')) WHERE "event_type" = 'rebate-settlement.ready'`,
        );
    }
}
