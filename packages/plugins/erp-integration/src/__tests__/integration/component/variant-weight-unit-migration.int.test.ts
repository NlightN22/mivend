import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

// Variable path: the migration lives outside this package's tsconfig root.
const MIGRATION_PATH =
    '../../../../../../../apps/server/src/migrations/1791616300000-variant-weight-unit';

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
    it('fills base-unit weight, leaves non-base and unit-less variants, refills sales-unit variants', async () => {
        await up();

        expect(await variants()).toEqual([
            { id: 1, wu: 'u-pcs', r: 1, w: 0.5, v: 0.001 },
            { id: 2, wu: 'u-box', r: null, w: null, v: null },
            { id: 3, wu: null, r: null, w: null, v: null },
            { id: 4, wu: null, r: 12, w: 7, v: 2 },
        ]);
    });

    it('is idempotent', async () => {
        await up();
        const first = await variants();
        await up();

        expect(await variants()).toEqual(first);
    });
});
