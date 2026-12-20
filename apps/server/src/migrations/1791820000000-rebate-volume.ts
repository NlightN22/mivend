import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateVolume1791820000000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_accrual_slice" ADD "volumeKg" numeric(15,3)`);
        await queryRunner.query(`ALTER TABLE "rebate_settlement" ADD "volumeKg" numeric(15,3)`);
        await queryRunner.query(`ALTER TABLE "rebate_accrual_slice" ADD "unweighedAmount" bigint`);
        await queryRunner.query(`ALTER TABLE "rebate_settlement" ADD "unweighedAmount" bigint`);
        // The catalog seeds a key once: the built-in volume template was a draft until the metric was calculated.
        await queryRunner.query(
            `UPDATE "rebate_template" SET status = 'published', "publishedAt" = now()
              WHERE key = 'rebate-volume' AND version = 1 AND status = 'draft'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_settlement" DROP COLUMN "unweighedAmount"`);
        await queryRunner.query(`ALTER TABLE "rebate_accrual_slice" DROP COLUMN "unweighedAmount"`);
        await queryRunner.query(`ALTER TABLE "rebate_settlement" DROP COLUMN "volumeKg"`);
        await queryRunner.query(`ALTER TABLE "rebate_accrual_slice" DROP COLUMN "volumeKg"`);
    }
}
