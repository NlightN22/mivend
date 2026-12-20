import { MigrationInterface, QueryRunner } from 'typeorm';

export class RebateScaleMethod1791811700000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "rebate_agreement" ADD "scaleMethod" character varying NOT NULL DEFAULT 'whole-turnover'`,
        );
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "rebate_agreement" DROP COLUMN "scaleMethod"`);
    }
}
