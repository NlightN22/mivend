import { MigrationInterface, QueryRunner } from 'typeorm';

// Reclassifies external orders the ERP never moved on (status cannot be derived, no reserve, no deadline) from the
// "confirmed" fallback to the neutral dictionary row; one history row each, the Vendure state is unchanged.
export class OrderNoActiveReserveStatus1791810700000 implements MigrationInterface {
    name = 'OrderNoActiveReserveStatus1791810700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "order_status_reference" ADD COLUMN IF NOT EXISTS "externalNoReserve" boolean NOT NULL DEFAULT false`,
        );
        await queryRunner.query(
            `INSERT INTO "order_status_reference"
                ("code", "name", "rank", "terminal", "customerVisible", "description", "source", "customerGroup",
                 "externalNoReserve", "isDeleted", "sourceVersion")
             VALUES ('NO_ACTIVE_RESERVE', 'Нет резерва в ERP',
                 2, true, true, 'Учётная система не сообщает ни статуса, ни резерва, ни срока резерва', 'mivend',
                 'no_reserve', true, false, '0')
             ON CONFLICT ("code") DO NOTHING`,
        );
        await queryRunner.query(
            `WITH moved AS (
                 UPDATE "order" o SET "customFieldsErpstatus" = 'NO_ACTIVE_RESERVE'
                  WHERE o."customFieldsIsexternal" = true
                    AND o."state" = 'PaymentAuthorized'
                    AND o."customFieldsErpstatus" = 'CONFIRMED'
                    AND o."customFieldsErpreserveuntil" IS NULL
                    AND COALESCE(o."customFieldsErpmarkedfordeletion", false) = false
                    AND COALESCE(o."customFieldsErporderstatus", '') = ''
                    AND NOT EXISTS (SELECT 1 FROM "erp_order_reserve" r WHERE r."orderId" = o."id"::text)
              RETURNING o."id"
             )
             INSERT INTO "order_status_history_entry" ("uuid", "orderId", "previousStatus", "status", "occurredAt")
             SELECT gen_random_uuid(), "id", 'CONFIRMED', 'NO_ACTIVE_RESERVE', now() FROM moved`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "order" SET "customFieldsErpstatus" = 'CONFIRMED' WHERE "customFieldsErpstatus" = 'NO_ACTIVE_RESERVE'`,
        );
        await queryRunner.query(
            `ALTER TABLE "order_status_reference" DROP COLUMN IF EXISTS "externalNoReserve"`,
        );
    }
}
