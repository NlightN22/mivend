import { MigrationInterface, QueryRunner } from 'typeorm';

// Variants without a default sales unit take weight and volume from the product's stock unit (#427).
const INDEXES: ReadonlyArray<{ name: string; create: string }> = [
    {
        name: 'IDX_variant_weight_unit_open',
        create: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_variant_weight_unit_open" ON "product_variant" ("customFieldsWeightunitid") WHERE "deletedAt" IS NULL AND "customFieldsDefaultsalesunitid" IS NULL`,
    },
    {
        name: 'IDX_variant_default_sales_unit',
        create: `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_variant_default_sales_unit" ON "product_variant" ("customFieldsDefaultsalesunitid") WHERE "deletedAt" IS NULL AND "customFieldsDefaultsalesunitid" IS NOT NULL`,
    },
];

export class VariantWeightUnit1791616300000 implements MigrationInterface {
    name = 'VariantWeightUnit1791616300000';
    // CONCURRENTLY cannot run in a transaction; product_variant must keep taking writes.
    transaction = false;

    private async createIndexes(queryRunner: QueryRunner): Promise<void> {
        for (const { name, create } of INDEXES) {
            await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
            await queryRunner.query(create);
            const [index] = await queryRunner.query(
                `SELECT i.indisvalid AS "valid" FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = $1`,
                [name],
            );
            if (!index?.valid) throw new Error(`Index ${name} was not built valid`);
        }
    }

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
        await this.createIndexes(queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const { name } of [...INDEXES].reverse()) {
            await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
        }
        await queryRunner.query(
            `ALTER TABLE "product_variant" DROP COLUMN IF EXISTS "customFieldsWeightunitid"`,
        );
    }
}
