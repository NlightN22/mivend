import { MigrationInterface, QueryRunner } from 'typeorm';

const REMOVED = ['ApproveDiscountRequest', 'ApproveSecurityLimit', 'ManageApprovalWorkflows'];
const DEFAULT_HOLDERS: Record<string, string[]> = {
    'department-head': ['ApproveDiscountRequest'],
    'general-director': [
        'ApproveDiscountRequest',
        'ApproveSecurityLimit',
        'ManageApprovalWorkflows',
    ],
    'security-officer': ['ApproveSecurityLimit'],
};

export class RemoveLegacyApprovalRights1791703300000 implements MigrationInterface {
    name = 'RemoveLegacyApprovalRights1791703300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `UPDATE "role" SET "permissions" = array_to_string(ARRAY(SELECT p FROM unnest(string_to_array("permissions", ',')) AS p WHERE NOT (p = ANY ($1))), ',') WHERE string_to_array("permissions", ',') && $1::text[]`,
            [REMOVED],
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const [code, rights] of Object.entries(DEFAULT_HOLDERS)) {
            await queryRunner.query(
                `UPDATE "role" SET "permissions" = array_to_string(ARRAY(SELECT DISTINCT p FROM unnest(string_to_array("permissions", ',') || $1::text[]) AS p), ',') WHERE "code" = $2`,
                [rights, code],
            );
        }
    }
}
