import { MigrationInterface, QueryRunner } from 'typeorm';

const HELD = 'held by an order check policy (pre-send-to-erp)';
const CODES = ['order.contract-unresolved', 'erp.buyer-counterparty-missing'];

export class SendHoldDataReasons1791702800000 implements MigrationInterface {
    name = 'SendHoldDataReasons1791702800000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "integration_outbox" SET "last_error" = $1
             WHERE "event_type" = 'order.confirmed' AND "status" = 'skipped'
               AND ("last_error" LIKE 'no Counterparty for customer%'
                    OR "last_error" LIKE 'no active contract for counterparty%')`,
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
        // Rewritten skip reasons are not restored: both reasons redrive the same way.
    }
}
