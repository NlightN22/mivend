import { MigrationInterface, QueryRunner } from 'typeorm';

export class MarketingTargetSales1791836000000 implements MigrationInterface {
    name = 'MarketingTargetSales1791836000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "marketing_activity" ADD "targetSales" bigint`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "marketing_activity" DROP COLUMN "targetSales"`);
    }
}
