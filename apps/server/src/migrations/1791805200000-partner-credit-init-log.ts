import { MigrationInterface, QueryRunner } from 'typeorm';

// #471: the one-time system fill of the partner credit figures has its own structure log operation; no data is written.
export class PartnerCreditInitLog1791805200000 implements MigrationInterface {
    name = 'PartnerCreditInitLog1791805200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync', 'credit-init'))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "partner_structure_log" WHERE "operation" = 'credit-init'`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync'))`,
        );
    }
}
