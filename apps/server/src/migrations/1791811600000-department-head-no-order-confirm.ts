import { MigrationInterface, QueryRunner } from 'typeorm';

// Owner decision: a department head neither confirms nor corrects orders (docs/access-control.md).
export class DepartmentHeadNoOrderConfirm1791811600000 implements MigrationInterface {
    name = 'DepartmentHeadNoOrderConfirm1791811600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = array_to_string(array_remove(string_to_array("permissions", ','), 'ConfirmOrder'), ',') WHERE "code" = 'department-head'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = concat_ws(',', NULLIF("permissions", ''), 'ConfirmOrder') WHERE "code" = 'department-head' AND NOT 'ConfirmOrder' = ANY (string_to_array("permissions", ','))`,
        );
    }
}
