import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CheckPolicySchedule1791903100000 } from '../../migrations/1791903100000-check-policy-schedule';

const { schema, extra } = testSchemaOptions('check_policy_schedule_migration');
let dataSource: DataSource;

const columns = async (): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'check_policy' ORDER BY column_name`,
            [schema],
        )
    ).map((r: { column_name: string }) => r.column_name);

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new CheckPolicySchedule1791903100000()[direction](runner);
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
    await dataSource.query(`CREATE TABLE check_policy (id serial PRIMARY KEY, stage varchar)`);
    await dataSource.query(`INSERT INTO check_policy (stage) VALUES ('draft')`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('check policy schedule columns (#548 B2)', () => {
    it('adds the date columns, leaves existing rows unscheduled and runs twice', async () => {
        await run('up');
        await run('up');
        expect(await columns()).toEqual(expect.arrayContaining(['blockFrom', 'warnFrom']));
        expect(await dataSource.query(`SELECT "warnFrom", "blockFrom" FROM check_policy`)).toEqual([
            { warnFrom: null, blockFrom: null },
        ]);
    });

    it('takes the columns down again', async () => {
        await run('down');
        expect(await columns()).toEqual(['id', 'stage']);
    });
});
