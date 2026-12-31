import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { IssuedPrintRecord1791887000000 } from '../../migrations/1791887000000-issued-print-record';

const TABLES = ['contract_document', 'rebate_agreement_document', 'special_terms_form'];
const { schema, extra } = testSchemaOptions('issued_print_record_migration');
let dataSource: DataSource;

const columns = async (table: string): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY column_name`,
            [schema, table],
        )
    ).map((r: { column_name: string }) => r.column_name);

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new IssuedPrintRecord1791887000000()[direction](runner);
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
    for (const table of TABLES) {
        await dataSource.query(`CREATE TABLE "${table}" (id serial PRIMARY KEY, number varchar)`);
        await dataSource.query(`INSERT INTO "${table}" (number) VALUES ('1000000001')`);
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('issued print record columns (#548)', () => {
    it('adds the three columns to every issued-document table and leaves old rows null', async () => {
        await run('up');
        for (const table of TABLES) {
            expect(await columns(table)).toEqual(
                expect.arrayContaining(['bodySha256', 'contentSha256', 'language']),
            );
            expect(
                await dataSource.query(
                    `SELECT "language", "bodySha256", "contentSha256" FROM "${table}"`,
                ),
            ).toEqual([{ language: null, bodySha256: null, contentSha256: null }]);
        }
    });

    it('refuses a hash longer than 64 characters and takes down the columns again', async () => {
        await expect(
            dataSource.query(`UPDATE "contract_document" SET "bodySha256" = repeat('a', 65)`),
        ).rejects.toThrow();
        await run('down');
        for (const table of TABLES) expect(await columns(table)).toEqual(['id', 'number']);
    });
});
