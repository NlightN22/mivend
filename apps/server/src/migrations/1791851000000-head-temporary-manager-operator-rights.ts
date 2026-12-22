import { MigrationInterface, QueryRunner } from 'typeorm';

// TEMPORARY (#527): the department head also holds what the manager and operator roles hold until 2027-01-12.
export const HEAD_TEMPORARY_PERMISSIONS = [
    'CreateOrder',
    'UpdateOrder',
    'ConfirmOrder',
    'ConfirmPaymentReceived',
    'CancelOrder',
    'AdjustPriceWithinLimit',
    'RequestPriceAdjustmentApproval',
    'RequestDiscountGrantApproval',
    'RecordRebateAcceptance',
    'ManageRebateAgreement',
    'CreatePartner',
];

export class HeadTemporaryManagerOperatorRights1791851000000 implements MigrationInterface {
    name = 'HeadTemporaryManagerOperatorRights1791851000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = concat_ws(',', NULLIF("permissions", ''), (SELECT string_agg(p, ',') FROM unnest($1::text[]) AS p WHERE NOT p = ANY (string_to_array("role"."permissions", ',')))) WHERE "code" = 'department-head'`,
            [HEAD_TEMPORARY_PERMISSIONS],
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = array_to_string(ARRAY(SELECT p FROM unnest(string_to_array("permissions", ',')) AS p WHERE NOT p = ANY ($1::text[])), ',') WHERE "code" = 'department-head'`,
            [HEAD_TEMPORARY_PERMISSIONS],
        );
    }
}
