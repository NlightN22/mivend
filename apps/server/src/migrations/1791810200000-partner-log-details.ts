import { MigrationInterface, QueryRunner } from 'typeorm';

const OPS = `'move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync', 'credit-init', 'credit-change', 'close-inactive', 'retire-empty', 'reactivate-linked'`;

// #330: the partner log carries the figures of a credit change and the manager change.
export class PartnerLogDetails1791810200000 implements MigrationInterface {
    name = 'PartnerLogDetails1791810200000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "partner_structure_log" ADD "details" jsonb`);
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN (${OPS}, 'owner-change'))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "partner_structure_log" WHERE "operation" = 'owner-change'`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN (${OPS}))`,
        );
        await queryRunner.query(`ALTER TABLE "partner_structure_log" DROP COLUMN "details"`);
    }
}
