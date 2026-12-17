import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { collectionDataChangedSince } from '../../../collection-data-changes';

const { schema, extra } = testSchemaOptions('erp_integration_collection_changes');
let dataSource: DataSource;

const TABLES = ['product', 'product_variant', 'facet_value', 'collection'] as const;
const connection = (): Parameters<typeof collectionDataChangedSince>[0] =>
    ({
        getRepository: () => dataSource.getRepository('Channel'),
    }) as never;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
        synchronize: false,
    });
    await dataSource.initialize();
    for (const table of TABLES)
        await dataSource.query(
            `CREATE TABLE ${table} (id serial PRIMARY KEY, "updatedAt" timestamp NOT NULL DEFAULT now())`,
        );
    await dataSource.query(`CREATE TABLE channel (id serial PRIMARY KEY)`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    for (const table of TABLES) await dataSource.query(`TRUNCATE ${table}`);
});

const ctx = {} as never;
const since = new Date('2026-12-17T10:00:00Z');
const old = `'2026-12-17 09:00:00'`;
const fresh = `'2026-12-17 10:05:00'`;

describe('collectionDataChangedSince (real Postgres)', () => {
    it('is false when every row was last touched before the sweep', async () => {
        for (const table of TABLES)
            await dataSource.query(`INSERT INTO ${table} ("updatedAt") VALUES (${old})`);
        expect(await collectionDataChangedSince(connection(), ctx, since)).toBe(false);
    });

    it('is false on empty tables', async () => {
        expect(await collectionDataChangedSince(connection(), ctx, since)).toBe(false);
    });

    it.each(TABLES)('is true when a %s row changed after the sweep', async table => {
        for (const other of TABLES)
            await dataSource.query(`INSERT INTO ${other} ("updatedAt") VALUES (${old})`);
        await dataSource.query(`INSERT INTO ${table} ("updatedAt") VALUES (${fresh})`);
        expect(await collectionDataChangedSince(connection(), ctx, since)).toBe(true);
    });
});
