import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractAmendment1791703800000 } from '../../migrations/1791703800000-contract-amendment';

const { schema, extra } = testSchemaOptions('contract_amendment_migration');
let dataSource: DataSource;

const insert = (contractId: number, batch: string | null): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO contract_amendment (uuid, number, "contractId", "effectiveFrom", type, "beforeValues", "afterValues", "batchUuid")
         VALUES (gen_random_uuid(), $1, $2, '2027-01-01', 'extension', '{}', '{}', $3)`,
        [`n${Math.random()}`, contractId, batch],
    );

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    const qr = dataSource.createQueryRunner();
    try {
        await new ContractAmendment1791703800000().up(qr);
    } finally {
        await qr.release();
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('contract_amendment is append-only in the database', () => {
    it('accepts inserts and refuses update and delete', async () => {
        await insert(1, null);
        await expect(
            dataSource.query(`UPDATE contract_amendment SET reason = 'x'`),
        ).rejects.toThrow(/append-only/);
        await expect(dataSource.query(`DELETE FROM contract_amendment`)).rejects.toThrow(
            /append-only/,
        );
        expect(await dataSource.query(`SELECT count(*)::int AS n FROM contract_amendment`)).toEqual(
            [{ n: 1 }],
        );
    });

    it('allows one amendment per batch and contract, and any number without a batch', async () => {
        const batch = '33333333-3333-4333-8333-333333333333';
        await insert(2, batch);
        await expect(insert(2, batch)).rejects.toThrow(/duplicate key/);
        await insert(3, batch);
        await insert(2, null);
        await insert(2, null);
    });
});
