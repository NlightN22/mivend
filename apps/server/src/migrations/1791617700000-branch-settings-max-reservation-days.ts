import { MigrationInterface, QueryRunner } from 'typeorm';

export class BranchSettingsMaxReservationDays1791617700000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "branch_settings" ADD COLUMN "prepaymentMaxReservationDays" integer NOT NULL DEFAULT 180`,
        );
        await queryRunner.query(
            `ALTER TABLE "branch_settings" ADD COLUMN "deferredMaxReservationDays" integer NOT NULL DEFAULT 14`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "branch_settings" DROP COLUMN "deferredMaxReservationDays"`,
        );
        await queryRunner.query(
            `ALTER TABLE "branch_settings" DROP COLUMN "prepaymentMaxReservationDays"`,
        );
    }
}
