import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

// Variable path: the migration lives outside this package's tsconfig root.
const MIGRATION_PATH = resolve(
    __dirname,
    '../../../../../../../apps/server/src/migrations/1791616300000-variant-weight-unit',
);

let dataSource: DataSource;
const { schema, extra } = testSchemaOptions('variant_weight_unit_migration');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE TABLE "product" (id serial PRIMARY KEY,
        "customFieldsErpstorageunitid" varchar)`);
    await dataSource.query(`CREATE TABLE "unit_record" ("entityId" varchar, "ratioToBase" float,
        "weightKg" float, "volumeM3" float)`);
    await dataSource.query(`CREATE TABLE "product_variant" (id serial PRIMARY KEY, "productId" int,
        "deletedAt" timestamp, "customFieldsDefaultsalesunitid" varchar,
        "customFieldsUnitratiotobase" float, "customFieldsUnitweightkg" float,
        "customFieldsUnitvolumem3" float)`);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE product, unit_record, product_variant RESTART IDENTITY');
    await dataSource.query(`INSERT INTO product ("customFieldsErpstorageunitid")
        VALUES ('u-pcs'), ('u-box'), (NULL), ('u-pcs')`);
    await dataSource.query(
        `INSERT INTO unit_record VALUES ('u-pcs', 1, 0.5, 0.001), ('u-box', 6, 3, 1), ('u-pack', 12, 7, 2)`,
    );
    await dataSource.query(`INSERT INTO product_variant ("productId", "customFieldsDefaultsalesunitid")
        VALUES (1, NULL), (2, NULL), (3, NULL), (4, 'u-pack')`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const up = async (): Promise<void> => {
    const { VariantWeightUnit1791616300000 } = await import(MIGRATION_PATH);
    await new VariantWeightUnit1791616300000().up(dataSource.createQueryRunner());
};

const variants = (): Promise<Array<Record<string, unknown>>> =>
    dataSource.query(`SELECT id, "customFieldsWeightunitid" AS wu, "customFieldsUnitratiotobase" AS r,
        "customFieldsUnitweightkg" AS w, "customFieldsUnitvolumem3" AS v FROM product_variant ORDER BY id`);

describe('variant weight unit backfill (real Postgres)', () => {
    it('fills base-unit weight and leaves non-base, unit-less and sales-unit variants alone', async () => {
        await up();

        expect(await variants()).toEqual([
            { id: 1, wu: 'u-pcs', r: 1, w: 0.5, v: 0.001 },
            { id: 2, wu: 'u-box', r: null, w: null, v: null },
            { id: 3, wu: null, r: null, w: null, v: null },
            { id: 4, wu: null, r: null, w: null, v: null },
        ]);
    });

    it('is idempotent', async () => {
        await up();
        const first = await variants();
        await up();

        expect(await variants()).toEqual(first);
    });

    it('refresh queries of the unit handler use the partial indexes', async () => {
        await dataSource.query(`INSERT INTO product_variant ("productId", "customFieldsDefaultsalesunitid")
            SELECT 1, CASE WHEN g % 2 = 0 THEN 'x' || g ELSE NULL END FROM generate_series(1, 30000) g`);
        await dataSource.query(`UPDATE product_variant SET "customFieldsWeightunitid" = 'w' || id
            WHERE "customFieldsDefaultsalesunitid" IS NULL`);
        await up();
        await dataSource.query('ANALYZE product_variant');
        const plan = async (where: string): Promise<string> =>
            (await dataSource.query(`EXPLAIN SELECT 1 FROM product_variant WHERE ${where}`))
                .map((r: Record<string, string>) => r['QUERY PLAN'])
                .join('\n');

        expect(
            await plan(
                `"customFieldsWeightunitid" = 'w5' AND "customFieldsDefaultsalesunitid" IS NULL AND "deletedAt" IS NULL`,
            ),
        ).toContain('IDX_variant_weight_unit_open');
        expect(
            await plan(`"customFieldsDefaultsalesunitid" = 'x4' AND "deletedAt" IS NULL`),
        ).toContain('IDX_variant_default_sales_unit');
    });
});
