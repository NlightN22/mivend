import { MigrationInterface, QueryRunner } from 'typeorm';

export class ManualPriceSetterErpId1791618000000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "order_line" ADD COLUMN IF NOT EXISTS "customFieldsManualpricesettererpid" character varying(255)`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "order_line" DROP COLUMN IF EXISTS "customFieldsManualpricesettererpid"`,
        );
    }
}
