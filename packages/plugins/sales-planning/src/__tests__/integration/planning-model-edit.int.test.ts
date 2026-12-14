import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
import { modelForNewPlan } from '../../planning-model/plan-model-choice';
import { PlanningModelEditService } from '../../planning-model/planning-model-edit.service';
import { PlanningModelKindService } from '../../planning-model/planning-model-kind.service';
import { SYSTEM_MODEL_CODE, seedPlanningModels } from '../../planning-model/planning-model-seed';
import { PlanningModelService } from '../../planning-model/planning-model.service';

// Real Postgres: rename and deactivate under the model lock, and the model a new plan may take.
let dataSource: DataSource;
let models: PlanningModelService;
let edits: PlanningModelEditService;
let connection: ReturnType<typeof createTestConnection>;
const { schema, extra } = testSchemaOptions('planning_model_edit');
const ctx = testRequestContext;
const ENTITIES = [...PLANNING_MODEL_ENTITIES, SalesPlan];
const dims = [
    { dimension: 'month', required: true },
    { dimension: 'department', required: true },
];
const create = (name: string, kindCode = 'territory'): ReturnType<typeof models.create> =>
    models.create(ctx, {
        name,
        kindCode,
        dimensions:
            kindCode === 'territory'
                ? dims
                : [
                      { dimension: 'month', required: true },
                      { dimension: 'partner', required: true },
                  ],
    });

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
    await seedPlanningModels((sql, params) => dataSource.query(sql, params));
    connection = createTestConnection(dataSource);
    models = new PlanningModelService(connection, new PlanningModelKindService(connection));
    edits = new PlanningModelEditService(connection, models);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('planning model edit', () => {
    it('renames and deactivates a model and keeps its dimensions', async () => {
        const model = await create('Before');
        const renamed = await edits.rename(ctx, model.id, '  After ');
        expect(renamed).toMatchObject({ name: 'After', code: model.code, active: true });
        const off = await edits.setActive(ctx, model.id, false);
        expect(off.active).toBe(false);
        expect(off.dimensions).toEqual(model.dimensions);
        expect((await edits.setActive(ctx, model.id, true)).active).toBe(true);
        await expect(edits.rename(ctx, model.id, ' ')).rejects.toThrow(/needs a name/);
    });

    it('starts a model with the default policy of its kind and changes it per model', async () => {
        const territory = await create('Policy');
        const financial = await models.create(ctx, {
            name: 'Policy fin',
            kindCode: 'financial',
            dimensions: [
                { dimension: 'month', required: true },
                { dimension: 'company', required: true },
            ],
        });
        expect(territory.compositionPolicy).toBe('FIXED');
        expect(financial.compositionPolicy).toBe('DYNAMIC');
        const hybrid = await edits.setCompositionPolicy(ctx, territory.id, 'HYBRID');
        expect(hybrid.compositionPolicy).toBe('HYBRID');
        const chosen = await connection.withTransaction(ctx, tx =>
            modelForNewPlan(connection, tx, Number(territory.id)),
        );
        expect(chosen?.compositionPolicy).toBe('HYBRID');
        await expect(edits.setCompositionPolicy(ctx, territory.id, 'ANY')).rejects.toThrow(
            /Unknown composition policy/,
        );
        const system = await models.read(ctx, { code: SYSTEM_MODEL_CODE });
        expect(system.compositionPolicy).toBe('FIXED');
        await expect(edits.setCompositionPolicy(ctx, system.id, 'DYNAMIC')).rejects.toThrow(
            /system/,
        );
    });

    it('refuses the system model and an unknown one', async () => {
        const system = await models.read(ctx, { code: SYSTEM_MODEL_CODE });
        await expect(edits.setActive(ctx, system.id, false)).rejects.toThrow(/system/);
        await expect(edits.rename(ctx, system.id, 'Other')).rejects.toThrow(UserInputError);
        await expect(edits.setActive(ctx, '999999', false)).rejects.toThrow(EntityNotFoundError);
        expect((await models.read(ctx, { code: SYSTEM_MODEL_CODE })).name).toBe(system.name);
    });

    it('keeps both changes when a policy change and a deactivation run at once', async () => {
        const model = await create('Policy race');
        await Promise.all([
            edits.setCompositionPolicy(ctx, model.id, 'DYNAMIC'),
            edits.setActive(ctx, model.id, false),
        ]);
        expect(await models.read(ctx, { id: model.id })).toMatchObject({
            compositionPolicy: 'DYNAMIC',
            active: false,
        });
    });

    it('keeps both changes when a rename and a deactivation run at once', async () => {
        const model = await create('Race');
        await Promise.all([
            edits.rename(ctx, model.id, 'Raced'),
            edits.setActive(ctx, model.id, false),
        ]);
        expect(await models.read(ctx, { id: model.id })).toMatchObject({
            name: 'Raced',
            active: false,
        });
    });
});

describe('the model a new plan takes', () => {
    const chooseModel = (id: string | null): ReturnType<typeof modelForNewPlan> =>
        connection.withTransaction(ctx, tx =>
            modelForNewPlan(connection, tx, id === null ? null : Number(id)),
        );
    const choose = async (id: string | null): Promise<number | null> =>
        (await chooseModel(id))?.id ?? null;

    it('is the system model unless one is chosen, and the chosen one when it is active and of the plan kind', async () => {
        const system = await models.read(ctx, { code: SYSTEM_MODEL_CODE });
        expect(await choose(null)).toBe(Number(system.id));
        const own = await create('Own');
        expect(await choose(own.id)).toBe(Number(own.id));
    });

    it('refuses an inactive model, an unknown one and a kind the plan builder does not support', async () => {
        const off = await create('Off');
        await edits.setActive(ctx, off.id, false);
        await expect(choose(off.id)).rejects.toThrow(/not active/);
        await expect(choose('999999')).rejects.toThrow(/Unknown/);
        const partner = await create('Partner kind', 'partner');
        await expect(choose(partner.id)).rejects.toThrow(/not built yet/);
    });
});
