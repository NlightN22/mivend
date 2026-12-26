import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { DropRebateOverlapApproval1791859000000 } from '../../migrations/1791859000000-drop-rebate-overlap-approval';
import { DropVariantLegacyWeight1791860000000 } from '../../migrations/1791860000000-drop-variant-legacy-weight';

const { schema, extra } = testSchemaOptions('drop_legacy_fields_migration');
let dataSource: DataSource;

const exists = async (name: string): Promise<boolean> => {
    const rows: Array<{ found: string | null }> = await dataSource.query(
        `SELECT to_regclass($1) AS found`,
        [`${schema}.${name}`],
    );
    return rows[0].found !== null;
};

const columns = async (table: string): Promise<string[]> => {
    const rows: Array<{ column_name: string }> = await dataSource.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2`,
        [schema, table],
    );
    return rows.map(r => r.column_name).sort();
};

const run = async (migration: { up(r: never): Promise<void> }): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await migration.up(runner as never);
    } finally {
        await runner.release();
    }
};

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE rebate_settlement (id serial PRIMARY KEY, number varchar, "overlapTrace" jsonb)`,
    );
    await dataSource.query(
        `CREATE TABLE rebate_accrual_slice (id serial PRIMARY KEY, amount bigint, "overlapTrace" jsonb)`,
    );
    await dataSource.query(`CREATE TABLE rebate_overlap_approval (id serial PRIMARY KEY)`);
    await dataSource.query(`CREATE SEQUENCE mivend_number_seq_rebate_overlap`);
    await dataSource.query(
        `CREATE TABLE product_variant (id serial PRIMARY KEY, sku varchar, "customFieldsWeight" double precision, "customFieldsUnitweightkg" double precision)`,
    );
    await dataSource.query(`INSERT INTO rebate_settlement (number) VALUES ('1')`);
    await dataSource.query(`INSERT INTO rebate_accrual_slice (amount) VALUES (5)`);
    await dataSource.query(
        `INSERT INTO product_variant (sku, "customFieldsWeight", "customFieldsUnitweightkg") VALUES ('a', 1.5, 2.5)`,
    );
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

describe('drop of the overlap approval table and the legacy variant weight', () => {
    it('drops the empty overlap approval table, its sequence and both overlap trace columns, keeping the rows', async () => {
        await run(new DropRebateOverlapApproval1791859000000());
        expect(await exists('rebate_overlap_approval')).toBe(false);
        expect(await exists('mivend_number_seq_rebate_overlap')).toBe(false);
        expect(await columns('rebate_settlement')).toEqual(['id', 'number']);
        expect(await columns('rebate_accrual_slice')).toEqual(['amount', 'id']);
        const rows = await dataSource.query(`SELECT number FROM rebate_settlement`);
        expect(rows).toEqual([{ number: '1' }]);
    });

    it('drops the legacy weight column and keeps the unit weight in kilograms', async () => {
        await run(new DropVariantLegacyWeight1791860000000());
        expect(await columns('product_variant')).toEqual(['customFieldsUnitweightkg', 'id', 'sku']);
        const rows = await dataSource.query(
            `SELECT "customFieldsUnitweightkg" AS kg FROM product_variant`,
        );
        expect(rows).toEqual([{ kg: 2.5 }]);
    });

    it('runs again without an error on a database already migrated', async () => {
        await run(new DropRebateOverlapApproval1791859000000());
        await run(new DropVariantLegacyWeight1791860000000());
        expect(await columns('product_variant')).not.toContain('customFieldsWeight');
    });
});
