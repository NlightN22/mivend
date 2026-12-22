import { MigrationInterface, QueryRunner } from 'typeorm';

const TYPES = ['trading-point-change', 'rebate-accrual-report'];

// Owner 2026-12-22: retro-bonuses are tried through employees from 2026-12-28; additive, a date already set stays.
export class RebateNotificationsFrom202612281791853000000 implements MigrationInterface {
    name = 'RebateNotificationsFrom202612281791853000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const code of TYPES) {
            await queryRunner.query(
                `INSERT INTO "notification_type_setting" ("uuid", "code", "enabledFrom")
                 VALUES (gen_random_uuid(), $1, DATE '2026-12-28')
                 ON CONFLICT ("code") DO UPDATE
                 SET "enabledFrom" = COALESCE("notification_type_setting"."enabledFrom", DATE '2026-12-28')`,
                [code],
            );
        }
    }

    public async down(): Promise<void> {
        // A date written by the owner or by a screen cannot be told from this one, so nothing is undone.
    }
}
