import { MigrationInterface, QueryRunner } from 'typeorm';

// Who pays (percent, information only) on special terms and marketing activities; additive (#529).
export class DiscountGrantFunding1791879000000 implements MigrationInterface {
    name = 'DiscountGrantFunding1791879000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" ADD COLUMN IF NOT EXISTS "fundingOwnPercent" numeric(5,2), ADD COLUMN IF NOT EXISTS "fundingSupplierPercent" numeric(5,2)`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "discount_registry_entry" DROP COLUMN IF EXISTS "fundingOwnPercent", DROP COLUMN IF EXISTS "fundingSupplierPercent"`,
        );
    }
}
