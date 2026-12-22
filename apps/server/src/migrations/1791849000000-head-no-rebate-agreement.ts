import { MigrationInterface, QueryRunner } from 'typeorm';

// Owner decision: the department head assigns and approves, an operator or manager creates the rebate agreement (docs/access-control.md).
export class HeadNoRebateAgreement1791849000000 implements MigrationInterface {
    name = 'HeadNoRebateAgreement1791849000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = array_to_string(array_remove(string_to_array("permissions", ','), 'ManageRebateAgreement'), ',') WHERE "code" = 'department-head'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = concat_ws(',', NULLIF("permissions", ''), 'ManageRebateAgreement') WHERE "code" = 'department-head' AND NOT 'ManageRebateAgreement' = ANY (string_to_array("permissions", ','))`,
        );
    }
}
