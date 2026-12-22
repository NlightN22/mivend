import { MigrationInterface, QueryRunner } from 'typeorm';

// Owner decision: only the marketer and the general director manage marketing activities (docs/access-control.md).
export class ManagerNoMarketingActivity1791848000000 implements MigrationInterface {
    name = 'ManagerNoMarketingActivity1791848000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = array_to_string(array_remove(string_to_array("permissions", ','), 'ManageMarketingActivity'), ',') WHERE "code" = 'manager'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = concat_ws(',', NULLIF("permissions", ''), 'ManageMarketingActivity') WHERE "code" = 'manager' AND NOT 'ManageMarketingActivity' = ANY (string_to_array("permissions", ','))`,
        );
    }
}
