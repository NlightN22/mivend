import { MigrationInterface, QueryRunner } from 'typeorm';

const EXISTING_TYPES = [
    'reservation-intervention',
    'reservation-erp-owned',
    'reservation-rejected-release',
    'reservation-reconciliation',
    'order-cancellation',
    'erp-reconciliation',
    'point-confirmation-expired',
    'payment-reconciliation',
];

// The types already sent before enabling dates existed start enabled in the past, so nothing changes on release.
export class NotificationTypeExistingDates1791617600000 implements MigrationInterface {
    name = 'NotificationTypeExistingDates1791617600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const code of EXISTING_TYPES) {
            await queryRunner.query(
                `INSERT INTO "notification_type_setting" ("uuid", "code", "enabledFrom")
                 VALUES (gen_random_uuid(), $1, DATE '2026-01-01')
                 ON CONFLICT ("code") DO UPDATE SET "enabledFrom" = COALESCE("notification_type_setting"."enabledFrom", DATE '2026-01-01')`,
                [code],
            );
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "notification_type_setting" WHERE "code" = ANY($1)`, [
            EXISTING_TYPES,
        ]);
    }
}
