import { MigrationInterface, QueryRunner } from 'typeorm';

// #473: the structure log also records partner population and its rollback.
export class PartnerPopulationLog1791804300000 implements MigrationInterface {
    name = 'PartnerPopulationLog1791804300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve', 'populate', 'populate-rollback'))`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DELETE FROM "partner_structure_log" WHERE "operation" IN ('populate', 'populate-rollback')`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" DROP CONSTRAINT "CHK_partner_structure_log_operation"`,
        );
        await queryRunner.query(
            `ALTER TABLE "partner_structure_log" ADD CONSTRAINT "CHK_partner_structure_log_operation" CHECK ("operation" IN ('move', 'split', 'merge', 'review-resolve'))`,
        );
    }
}
