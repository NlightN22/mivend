import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropDiscountLimitRight1791700500000 implements MigrationInterface {
    name = 'DropDiscountLimitRight1791700500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = array_to_string(array_remove(string_to_array("permissions", ','), 'ManageDiscountLimits'), ',') WHERE "permissions" ~ '(^|,)ManageDiscountLimits(,|$)'`,
        );
    }

    public async down(): Promise<void> {
        // The right no longer exists; nothing to restore.
    }
}
