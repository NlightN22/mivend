import { MigrationInterface, QueryRunner } from 'typeorm';

const OPS = `'move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync', 'credit-init', 'credit-change', 'close-inactive', 'retire-empty', 'reactivate-linked', 'owner-change'`;

// #530: the partner log carries price type changes.
export class PartnerPriceTypeLog1791865000000 implements MigrationInterface {
    name = 'PartnerPriceTypeLog1791865000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN (${OPS}, 'price-type-change'))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "partner_structure_log" WHERE "operation" = 'price-type-change'`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT IF EXISTS "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN (${OPS}))`,
        );
    }
}
