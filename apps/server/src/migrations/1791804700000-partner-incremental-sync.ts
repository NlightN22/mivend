import { MigrationInterface, QueryRunner } from 'typeorm';

// #471: partners are created continuously for new counterparties; the sync has its own log operation and settings.
export class PartnerIncrementalSync1791804700000 implements MigrationInterface {
    name = 'PartnerIncrementalSync1791804700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback', 'populate-sync'))`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD "customFieldsPartnersyncgrouperpid" character varying(255)`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD "customFieldsPartnersyncintervalminutes" integer DEFAULT '15'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN "customFieldsPartnersyncintervalminutes"`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN "customFieldsPartnersyncgrouperpid"`,
        );
        await queryRunner.query(
            `DELETE FROM "partner_structure_log" WHERE "operation" = 'populate-sync'`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback'))`,
        );
    }
}
