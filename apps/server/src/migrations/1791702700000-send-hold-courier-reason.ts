import { MigrationInterface, QueryRunner } from 'typeorm';

const HELD = 'held by an order check policy (pre-send-to-erp)';

export class SendHoldCourierReason1791702700000 implements MigrationInterface {
    name = 'SendHoldCourierReason1791702700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "integration_outbox" SET "last_error" = $1
             WHERE "event_type" = 'order.confirmed' AND "status" = 'skipped'
               AND "last_error" = 'courier delivery without a trading point'`,
            [HELD],
        );
        await queryRunner.query(
            `INSERT INTO "check_stale_request" ("uuid", "kind", "key")
             VALUES (gen_random_uuid(), 'check-code', 'delivery.freight-trading-point')
             ON CONFLICT ("kind", "key") DO UPDATE SET "version" = "check_stale_request"."version" + 1,
                 "updatedAt" = now(), "claimedUntil" = NULL, "claimToken" = NULL`,
        );
    }

    public async down(): Promise<void> {
        // Rewritten skip reasons are not restored: both reasons redrive the same way.
    }
}
