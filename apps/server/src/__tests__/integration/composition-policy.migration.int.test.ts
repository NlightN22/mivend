import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import {
    compositionPolicyDown,
    compositionPolicyUp,
} from '../../migrations/wave180/planning-model-composition-policy';

const { schema, extra } = testSchemaOptions('composition_policy_migration');
let dataSource: DataSource;

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const qr = dataSource.createQueryRunner();
    try {
        await { up: compositionPolicyUp, down: compositionPolicyDown }[direction](qr);
    } finally {
        await qr.release();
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
    await dataSource.query(`
        CREATE TABLE "planning_model_kind" ("id" serial PRIMARY KEY, "code" varchar);
        CREATE TABLE "planning_model" ("id" serial PRIMARY KEY, "kindId" int);
        INSERT INTO "planning_model_kind" ("code") VALUES ('financial'), ('territory'), ('partner');
        INSERT INTO "planning_model" ("kindId") VALUES (2), (1), (3);`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('composition policy migration (integration, real Postgres)', () => {
    it('gives each existing model the default of its kind', async () => {
        await run('up');
        const models = await dataSource.query(
            `SELECT "compositionPolicy" AS p FROM "planning_model" ORDER BY id`,
        );
        expect(models.map((m: { p: string }) => m.p)).toEqual(['FIXED', 'DYNAMIC', 'DYNAMIC']);
    });

    it('reverses cleanly', async () => {
        await run('down');
        const [{ n }] = await dataSource.query(
            `SELECT COUNT(*)::int AS n FROM information_schema.columns WHERE table_schema = current_schema() AND column_name IN ('compositionPolicy', 'defaultCompositionPolicy')`,
        );
        expect(n).toBe(0);
    });
});
