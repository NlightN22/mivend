import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, EntityNotFoundError, UserInputError } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { PlanningModelKindService } from '../../planning-model/planning-model-kind.service';
import { SYSTEM_MODEL_CODE, seedPlanningModels } from '../../planning-model/planning-model-seed';
import { PlanningModelService } from '../../planning-model/planning-model.service';

// Real Postgres: the seed, the dimension rules read from the reference rows and the code uniqueness under concurrency.
let dataSource: DataSource;
let models: PlanningModelService;
const { schema, extra } = testSchemaOptions('planning_model');
const ctx = testRequestContext;
const ENTITIES = [...PLANNING_MODEL_ENTITIES, SalesPlan];
const seed = (): Promise<void> =>
    seedPlanningModels((sql, params) => dataSource.query(sql, params));
const count = async (table: string): Promise<number> =>
    Number((await dataSource.query(`SELECT COUNT(*) AS n FROM "${table}"`))[0].n);
const territoryDims = [
    { dimension: 'month', required: true },
    { dimension: 'department', required: true },
    { dimension: 'brand', required: false },
];

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `INSERT INTO "sales_plan" ("uuid", "number", "periodStart", "periodEnd", "departmentErpId", "ownerAdministratorId")
         VALUES (gen_random_uuid(), '1', '2026-12-01', '2026-12-31', 'd1', '7'),
                (gen_random_uuid(), '2', '2026-12-01', '2026-12-31', 'd2', '7')`,
    );
    await dataSource.query(`UPDATE "sales_plan" SET "territoryId" = NULL`);
    await seed();
    const connection = createTestConnection(dataSource);
    models = new PlanningModelService(connection, new PlanningModelKindService(connection));
});

afterAll(async () => {
    vi.restoreAllMocks();
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('planning model seed', () => {
    it('maps every existing plan to the one system territory model with today shape', async () => {
        const plans = await dataSource.query(`SELECT "modelId" FROM "sales_plan"`);
        const system = await models.read(ctx, { code: SYSTEM_MODEL_CODE });
        expect(plans.map((p: { modelId: number }) => String(p.modelId))).toEqual([
            system.id,
            system.id,
        ]);
        expect(system).toMatchObject({ kindCode: 'territory', system: true, granularity: 'month' });
        expect(system.dimensions.map(d => [d.dimension, d.position, d.required])).toEqual([
            ['month', 0, true],
            ['department', 1, true],
            ['territory', 2, false],
        ]);
    });

    it('is idempotent and safe when two processes seed at once', async () => {
        const before = [
            await count('planning_model'),
            await count('planning_model_dimension'),
            await count('planning_model_kind_dimension'),
        ];
        await Promise.all([seed(), seed()]);
        expect([
            await count('planning_model'),
            await count('planning_model_dimension'),
            await count('planning_model_kind_dimension'),
        ]).toEqual(before);
        expect(await count('planning_model_kind')).toBe(4);
    });

    it('does not take a plan that already has a model', async () => {
        const created = await models.create(ctx, {
            name: 'Own',
            kindCode: 'territory',
            dimensions: territoryDims,
        });
        await dataSource.query(`UPDATE "sales_plan" SET "modelId" = $1 WHERE "number" = '1'`, [
            created.id,
        ]);
        await seed();
        const [row] = await dataSource.query(
            `SELECT "modelId" FROM "sales_plan" WHERE "number" = '1'`,
        );
        expect(String(row.modelId)).toBe(created.id);
    });
});

describe('planning model service', () => {
    it('creates a model with a generated code and dimensions in key order', async () => {
        const created = await models.create(ctx, {
            name: ' Partner growth ',
            kindCode: 'partner',
            dimensions: [
                { dimension: 'month', required: true },
                { dimension: 'partner', required: true },
                { dimension: 'brand', required: true },
            ],
        });
        expect(created).toMatchObject({
            name: 'Partner growth',
            kindCode: 'partner',
            granularity: 'month',
            active: true,
            system: false,
        });
        expect(created.code).toMatch(/^partner-growth-[a-z0-9]{5}$/);
        expect(created.dimensions.map(d => [d.dimension, d.position])).toEqual([
            ['month', 0],
            ['partner', 1],
            ['brand', 2],
        ]);
        expect(await models.read(ctx, { id: created.id })).toEqual(created);
    });

    it('refuses combinations the kind does not allow and writes nothing', async () => {
        const before = await count('planning_model');
        await expect(
            models.create(ctx, {
                name: 'Bad',
                kindCode: 'distribution',
                dimensions: [
                    { dimension: 'month', required: true },
                    { dimension: 'territory', required: true },
                ],
            }),
        ).rejects.toThrow(/brand is missing/);
        await expect(
            models.create(ctx, { name: 'Bad', kindCode: 'unknown', dimensions: territoryDims }),
        ).rejects.toThrow(UserInputError);
        await expect(
            models.create(ctx, { name: '  ', kindCode: 'territory', dimensions: territoryDims }),
        ).rejects.toThrow(/needs a name/);
        expect(await count('planning_model')).toBe(before);
    });

    it('keeps the code unique when two creators generate the same one at once', async () => {
        let calls = 0;
        vi.spyOn(Math, 'random').mockImplementation(() => (++calls <= 2 ? 0.5 : 0.7));
        const input = { name: 'Race', kindCode: 'territory', dimensions: territoryDims };
        const [a, b] = await Promise.all([models.create(ctx, input), models.create(ctx, input)]);
        vi.restoreAllMocks();
        expect(new Set([a.code, b.code]).size).toBe(2);
        const rows = await dataSource.query(
            `SELECT code FROM "planning_model" WHERE name = 'Race'`,
        );
        expect(rows).toHaveLength(2);
    });

    it('lists with a kind and an active filter and reads by exactly one key', async () => {
        const partner = await models.list(ctx, { kindCode: 'partner' });
        expect(partner.items.map(m => m.kindCode)).toEqual(['partner']);
        expect(partner.totalItems).toBe(1);
        await dataSource.query(`UPDATE "planning_model" SET "active" = false WHERE code = $1`, [
            partner.items[0].code,
        ]);
        expect((await models.list(ctx, { active: false })).items.map(m => m.code)).toEqual([
            partner.items[0].code,
        ]);
        const all = await models.list(ctx, { take: 2, skip: 0 });
        expect(all.items).toHaveLength(2);
        expect(all.totalItems).toBeGreaterThan(2);
        await expect(models.read(ctx, {})).rejects.toThrow(UserInputError);
        await expect(models.read(ctx, { id: '999999' })).rejects.toThrow(EntityNotFoundError);
    });
});
