import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractFileVerification1791896000000 } from '../../migrations/1791896000000-contract-file-verification';

const { schema, extra } = testSchemaOptions('contract_file_verification_migration');
let dataSource: DataSource;

const columns = async (): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'contract_file' ORDER BY column_name`,
            [schema],
        )
    ).map((r: { column_name: string }) => r.column_name);

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new ContractFileVerification1791896000000()[direction](runner);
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
    await dataSource.query(`CREATE TABLE contract_file (id serial PRIMARY KEY, kind varchar)`);
    await dataSource.query(`INSERT INTO contract_file (kind) VALUES ('scan')`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('contract file verification columns (#548 B1)', () => {
    it('adds the columns, leaves existing files unverified and runs twice', async () => {
        await run('up');
        await run('up');
        expect(await columns()).toEqual(
            expect.arrayContaining([
                'mismatchAcknowledged',
                'verificationFacts',
                'verificationStatus',
                'verifiedAt',
            ]),
        );
        expect(
            await dataSource.query(
                `SELECT "verificationStatus", "verifiedAt", "verificationFacts", "mismatchAcknowledged" FROM contract_file`,
            ),
        ).toEqual([
            {
                verificationStatus: null,
                verifiedAt: null,
                verificationFacts: null,
                mismatchAcknowledged: false,
            },
        ]);
    });

    it('takes the columns down again', async () => {
        await run('down');
        expect(await columns()).toEqual(['id', 'kind']);
    });
});
