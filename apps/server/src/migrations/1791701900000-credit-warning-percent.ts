import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreditWarningPercent1791701900000 implements MigrationInterface {
    name = 'CreditWarningPercent1791701900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD "customFieldsCreditwarningpercent" integer DEFAULT '80'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN "customFieldsCreditwarningpercent"`,
        );
    }
}
