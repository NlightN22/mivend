import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SettlementBalanceUpdatedAtIndex1791867000000 } from '../../migrations/1791867000000-settlement-balance-updated-at-index';

const { schema, extra } = testSchemaOptions('settlement_balance_index_migration');
let dataSource: DataSource;

async function run(direction: 'up' | 'down'): Promise<void> {
    const runner = dataSource.createQueryRunner();
    try {
        await new SettlementBalanceUpdatedAtIndex1791867000000()[direction](runner);
    } finally {
        await runner.release();
    }
}

const indexCount = async (): Promise<number> =>
    (
        await dataSource.query(
            `SELECT 1 FROM pg_indexes WHERE schemaname = $1 AND indexname = 'IDX_settlement_balance_updated_at'`,
            [schema],
        )
    ).length;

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
        `CREATE TABLE settlement_balance (id serial PRIMARY KEY, "updatedAt" timestamptz DEFAULT now())`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('settlement balance updatedAt index migration', () => {
    it('creates the index, runs again without failing, and the down drops it', async () => {
        await run('up');
        await run('up');
        expect(await indexCount()).toBe(1);
        await run('down');
        expect(await indexCount()).toBe(0);
    });
});
