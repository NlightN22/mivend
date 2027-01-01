import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PrintedBodySource1791895000000 } from '../../migrations/1791895000000-printed-body-source';

const TABLES = ['contract_document', 'rebate_agreement_document', 'special_terms_form'];
const { schema, extra } = testSchemaOptions('printed_body_source_migration');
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
        await new PrintedBodySource1791895000000()[direction](runner);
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

describe('printed body source column (#547)', () => {
    it('adds the column to every issued-document table, leaves old rows null and runs twice', async () => {
        await run('up');
        await run('up');
        for (const table of TABLES) {
            expect(await columns(table)).toContain('bodySource');
            expect(await dataSource.query(`SELECT "bodySource" FROM "${table}"`)).toEqual([
                { bodySource: null },
            ]);
        }
    });

    it('takes the column down again', async () => {
        await run('down');
        for (const table of TABLES) expect(await columns(table)).toEqual(['id', 'number']);
    });
});
