import { DataSource, type MigrationInterface } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PlanningDimensionSegmentName1791900000000 } from '../../migrations/1791900000000-planning-dimension-segment-name';

const { schema, extra } = testSchemaOptions('planning_dimension_segment_name_migration');
let dataSource: DataSource;

const run = async (migration: MigrationInterface, direction: 'up' | 'down'): Promise<void> => {
    const runner = dataSource.createQueryRunner();
    try {
        await migration[direction](runner);
    } finally {
        await runner.release();
    }
};

const names = async (): Promise<Record<string, string>> => {
    const rows: { code: string; name: string }[] = await dataSource.query(
        `SELECT code, name FROM planning_dimension_kind`,
    );
    return Object.fromEntries(rows.map(r => [r.code, r.name]));
};

const seed = async (channelName: string): Promise<void> => {
    await dataSource.query(`DELETE FROM planning_dimension_kind`);
    await dataSource.query(
        `INSERT INTO planning_dimension_kind (code, name) VALUES ('channel', $1), ('period', 'Period')`,
        [channelName],
    );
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
        `CREATE TABLE planning_dimension_kind (code varchar PRIMARY KEY, name varchar NOT NULL)`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('planning dimension segment name migration (integration, real Postgres)', () => {
    it('renames the seeded name, is idempotent, and down restores it', async () => {
        await seed('Sales channel');
        await run(new PlanningDimensionSegmentName1791900000000(), 'up');
        await run(new PlanningDimensionSegmentName1791900000000(), 'up');
        expect(await names()).toEqual({ channel: 'Sales segment', period: 'Period' });

        await run(new PlanningDimensionSegmentName1791900000000(), 'down');
        expect(await names()).toEqual({ channel: 'Sales channel', period: 'Period' });
    });

    it('leaves a custom name untouched', async () => {
        await seed('Our own name');
        await run(new PlanningDimensionSegmentName1791900000000(), 'up');
        expect((await names()).channel).toBe('Our own name');
    });
});
