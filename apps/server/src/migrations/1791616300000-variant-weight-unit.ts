import { MigrationInterface, QueryRunner } from 'typeorm';

// Variants without a default sales unit take weight and volume from the product's stock unit (#427).
export class VariantWeightUnit1791616300000 implements MigrationInterface {
    name = 'VariantWeightUnit1791616300000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "product_variant" ADD COLUMN IF NOT EXISTS "customFieldsWeightunitid" character varying(255)`,
        );
        await queryRunner.query(
            `UPDATE "product_variant" v SET "customFieldsWeightunitid" = p."customFieldsErpstorageunitid"
               FROM "product" p
              WHERE p.id = v."productId" AND v."deletedAt" IS NULL
                AND v."customFieldsDefaultsalesunitid" IS NULL
                AND p."customFieldsErpstorageunitid" IS NOT NULL
                AND v."customFieldsWeightunitid" IS DISTINCT FROM p."customFieldsErpstorageunitid"`,
        );
        await queryRunner.query(
            `UPDATE "product_variant" v SET "customFieldsUnitratiotobase" = u."ratioToBase",
                    "customFieldsUnitweightkg" = u."weightKg", "customFieldsUnitvolumem3" = u."volumeM3"
               FROM "unit_record" u
              WHERE u."entityId" = v."customFieldsWeightunitid" AND u."ratioToBase" = 1
                AND v."deletedAt" IS NULL AND v."customFieldsDefaultsalesunitid" IS NULL
                AND (v."customFieldsUnitratiotobase" IS DISTINCT FROM u."ratioToBase"
                  OR v."customFieldsUnitweightkg" IS DISTINCT FROM u."weightKg"
                  OR v."customFieldsUnitvolumem3" IS DISTINCT FROM u."volumeM3")`,
        );
        await queryRunner.query(
            `UPDATE "product_variant" v SET "customFieldsUnitratiotobase" = u."ratioToBase",
                    "customFieldsUnitweightkg" = u."weightKg", "customFieldsUnitvolumem3" = u."volumeM3"
               FROM "unit_record" u
              WHERE u."entityId" = v."customFieldsDefaultsalesunitid" AND v."deletedAt" IS NULL
                AND (v."customFieldsUnitratiotobase" IS DISTINCT FROM u."ratioToBase"
                  OR v."customFieldsUnitweightkg" IS DISTINCT FROM u."weightKg"
                  OR v."customFieldsUnitvolumem3" IS DISTINCT FROM u."volumeM3")`,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `ALTER TABLE "product_variant" DROP COLUMN IF EXISTS "customFieldsWeightunitid"`,
        );
    }
}
