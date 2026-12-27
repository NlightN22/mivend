import { MigrationInterface, QueryRunner } from 'typeorm';

// The customer warning before an automatic cancel starts enabled; a date staff already set is kept.
export class OrderCancelWarningType1791863000000 implements MigrationInterface {
    name = 'OrderCancelWarningType1791863000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `INSERT INTO "notification_type_setting" ("uuid", "code", "enabledFrom")
             VALUES (gen_random_uuid(), 'order-cancel-warning', CURRENT_DATE)
             ON CONFLICT ("code") DO UPDATE SET "enabledFrom" = CURRENT_DATE
             WHERE "notification_type_setting"."enabledFrom" IS NULL`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "notification_type_setting" WHERE "code" = 'order-cancel-warning'`,
        );
    }
}
