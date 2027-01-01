import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ConcentrationClassThresholds1791896000000 } from '../../migrations/1791896000000-concentration-class-thresholds';

const { schema, extra } = testSchemaOptions('concentration_thresholds_migration');
let dataSource: DataSource;

const columns = async (): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'global_settings' ORDER BY column_name`,
            [schema],
        )
    ).map((r: { column_name: string }) => r.column_name);

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await new ConcentrationClassThresholds1791896000000()[direction](runner);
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
    await dataSource.query(`CREATE TABLE "global_settings" (id serial PRIMARY KEY)`);
    await dataSource.query(`INSERT INTO "global_settings" DEFAULT VALUES`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('concentration class thresholds columns (#493)', () => {
    it('adds both columns, gives existing rows the defaults and runs twice', async () => {
        await run('up');
        await run('up');
        expect(await dataSource.query(`SELECT * FROM "global_settings"`)).toEqual([
            {
                id: 1,
                customFieldsConcentrationclassapercent: 80,
                customFieldsConcentrationclassbpercent: 15,
            },
        ]);
    });

    it('takes the columns down again', async () => {
        await run('down');
        expect(await columns()).toEqual(['id']);
    });
});
