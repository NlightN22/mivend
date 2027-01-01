import { MigrationInterface, QueryRunner } from 'typeorm';

// Sales concentration class A/B share thresholds (%); additive, existing rows get the defaults.
export class ConcentrationClassThresholds1791896000000 implements MigrationInterface {
    name = 'ConcentrationClassThresholds1791896000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD COLUMN IF NOT EXISTS "customFieldsConcentrationclassapercent" integer DEFAULT '80'`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" ADD COLUMN IF NOT EXISTS "customFieldsConcentrationclassbpercent" integer DEFAULT '15'`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN IF EXISTS "customFieldsConcentrationclassbpercent"`,
        );
        await queryRunner.query(
            `ALTER TABLE "global_settings" DROP COLUMN IF EXISTS "customFieldsConcentrationclassapercent"`,
        );
    }
}
