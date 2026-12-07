import { MigrationInterface, QueryRunner } from 'typeorm';

const HELD = 'held by an order check policy (pre-send-to-erp)';
const CODES = ['delivery.freight-trading-point', 'delivery.freight-point-unconfirmed'];

export class SendHoldPointReason1791702900000 implements MigrationInterface {
    name = 'SendHoldPointReason1791702900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "integration_outbox" SET "last_error" = $1
             WHERE "event_type" = 'order.confirmed' AND "status" = 'skipped'
               AND "last_error" = 'trading point not confirmed by the ERP yet'`,
            [HELD],
        );
        for (const code of CODES) {
            await queryRunner.query(
                `INSERT INTO "check_stale_request" ("uuid", "kind", "key")
                 VALUES (gen_random_uuid(), 'check-code', $1)
                 ON CONFLICT ("kind", "key") DO UPDATE SET "version" = "check_stale_request"."version" + 1,
                     "updatedAt" = now(), "claimedUntil" = NULL, "claimToken" = NULL`,
                [code],
            );
        }
    }

    public async down(): Promise<void> {
        // Rewritten skip reasons are not restored: the redrive sweep rebuilds a held row, which stores the new finding.
    }
}
