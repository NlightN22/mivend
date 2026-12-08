import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CreditTermRequestNumber1791703100000 } from '../../migrations/1791703100000-credit-term-request-number';

const { schema, extra } = testSchemaOptions('credit_term_request_number_migration');
let dataSource: DataSource;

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
        `CREATE TABLE credit_term_request (id serial PRIMARY KEY, uuid uuid NOT NULL)`,
    );
    await dataSource.query(
        `INSERT INTO credit_term_request (uuid) VALUES (gen_random_uuid()), (gen_random_uuid()), (gen_random_uuid())`,
    );
    const runner = dataSource.createQueryRunner();
    try {
        await new CreditTermRequestNumber1791703100000().up(runner);
    } finally {
        await runner.release();
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('credit term request number migration', () => {
    it('numbers existing rows in id order with digits only', async () => {
        const rows: Array<{ number: string }> = await dataSource.query(
            `SELECT number FROM credit_term_request ORDER BY id`,
        );
        expect(rows.map(r => r.number)).toEqual(['0000001', '0000002', '0000003']);
    });

    it('refuses a row without a number and a duplicate number', async () => {
        await expect(
            dataSource.query(`INSERT INTO credit_term_request (uuid) VALUES (gen_random_uuid())`),
        ).rejects.toThrow(/null value/);
        await expect(
            dataSource.query(
                `INSERT INTO credit_term_request (uuid, number) VALUES (gen_random_uuid(), '0000001')`,
            ),
        ).rejects.toThrow(/duplicate key/);
    });

    it('gives parallel writers distinct numbers from the sequence', async () => {
        await Promise.all(
            Array.from({ length: 20 }, () =>
                dataSource.query(
                    `INSERT INTO credit_term_request (uuid, number)
                     VALUES (gen_random_uuid(), lpad(nextval('mivend_number_seq_credit_term_request')::text, 7, '0'))`,
                ),
            ),
        );
        const [{ n, d }] = await dataSource.query(
            `SELECT count(*)::int AS n, count(DISTINCT number)::int AS d FROM credit_term_request`,
        );
        expect(n).toBe(23);
        expect(d).toBe(23);
    });
});
