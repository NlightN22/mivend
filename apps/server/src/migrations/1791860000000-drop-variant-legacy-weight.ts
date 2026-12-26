import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropVariantLegacyWeight1791860000000 implements MigrationInterface {
    name = 'DropVariantLegacyWeight1791860000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "product_variant" DROP COLUMN IF EXISTS "customFieldsWeight"`,
        );
    }

    // Owner 2026-12-26: the legacy weight field is dropped; unit weight in kilograms stays on the variant.
    public async down(): Promise<void> {
        return;
    }
}
