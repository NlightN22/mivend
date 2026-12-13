import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PlanningModelRegistry1791806300000 } from '../../migrations/1791806300000-planning-model-registry';

const { schema, extra } = testSchemaOptions('planning_model_registry_migration');
let dataSource: DataSource;

const run = async (direction: 'up' | 'down'): Promise<void> => {
    const qr = dataSource.createQueryRunner();
    try {
        await new PlanningModelRegistry1791806300000()[direction](qr);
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
        CREATE TABLE "sales_plan" ("id" serial PRIMARY KEY, "number" varchar, "territoryId" int);
        INSERT INTO "sales_plan" ("number", "territoryId") VALUES ('1', NULL), ('2', 5), ('3', NULL);`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('planning model registry migration (integration, real Postgres)', () => {
    it('seeds the reference rows and puts every existing plan on the one system model', async () => {
        await run('up');
        const models = await dataSource.query(
            `SELECT m.id, m.code, m.system, k.code AS kind FROM "planning_model" m JOIN "planning_model_kind" k ON k.id = m."kindId"`,
        );
        expect(models).toEqual([
            { id: expect.any(Number), code: 'system-territory', system: true, kind: 'territory' },
        ]);
        const plans = await dataSource.query(`SELECT "modelId" FROM "sales_plan" ORDER BY id`);
        expect(plans.map((p: { modelId: number }) => p.modelId)).toEqual([
            models[0].id,
            models[0].id,
            models[0].id,
        ]);
        const kinds = await dataSource.query(
            `SELECT code FROM "planning_model_kind" ORDER BY "sortOrder"`,
        );
        expect(kinds.map((k: { code: string }) => k.code)).toEqual([
            'financial',
            'territory',
            'partner',
            'distribution',
        ]);
        const dims = await dataSource.query(
            `SELECT d.code, md."position", md.required FROM "planning_model_dimension" md JOIN "planning_dimension_kind" d ON d.id = md."dimensionKindId" ORDER BY md."position"`,
        );
        expect(dims).toEqual([
            { code: 'month', position: 0, required: true },
            { code: 'department', position: 1, required: true },
            { code: 'territory', position: 2, required: false },
        ]);
    });

    it('reverses cleanly', async () => {
        await run('down');
        const [{ n }] = await dataSource.query(
            `SELECT COUNT(*)::int AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'sales_plan' AND column_name = 'modelId'`,
        );
        expect(n).toBe(0);
    });
});
