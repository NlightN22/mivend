import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { todayIso, type TerritoryCompositionDto } from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanTerritoryService } from '../../sales-plan-territory.service';
import { SalesPlanService, type CreatePlanInput } from '../../sales-plan.service';

// Real Postgres: the plan of a territory, its frozen composition and the one live plan per territory and period.
let dataSource: DataSource;
let plans: SalesPlanService;
let lifecycle: SalesPlanLifecycleService;
let sequence = 0;
let composition: Record<number, TerritoryCompositionDto>;
const erpIdOfAdministrator: Record<string, string | null> = {
    '2': 'head-2',
    '3': 'mgr-3',
    '4': 'mgr-4',
    '5': null,
    '6': 'head-6',
};

const { schema, extra } = testSchemaOptions('sales_plan_territory');
const ctx = testRequestContext;
const ENTITIES = [
    SalesPlanCancellation,
    SalesPlanRangeDismissal,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesSliceSet,
    SalesSliceSetMember,
    SalesSliceSetRule,
];

const territory = (
    id: number,
    over: Partial<TerritoryCompositionDto> = {},
): TerritoryCompositionDto => ({
    territoryId: String(id),
    name: `Territory ${id}`,
    channelName: 'b2b',
    departmentErpId: 'dept-1',
    headAdministratorId: '2',
    assigneeAdministratorId: '3',
    memberPartnerUuids: ['c1', 'c2'],
    ...over,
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
    const connection = createTestConnection(dataSource);
    const administrators = {
        getRepository: () => ({
            findOneBy: async ({ id }: { id: string }) => ({
                customFields: { erpId: erpIdOfAdministrator[id] },
            }),
        }),
    };
    const composer = { on: async (_c: unknown, id: number) => composition[id] };
    const territories = new SalesPlanTerritoryService(
        administrators as never,
        composer as never,
        { capture: async () => undefined, drop: async () => undefined } as never,
    );
    const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
    plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        territories,
        {} as never,
    );
    lifecycle = new SalesPlanLifecycleService(connection);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_slice_set, sales_slice_set_member, sales_slice_set_rule RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion", "factSource") VALUES ('turnover', 'Turnover', true, 1, 'turnover')`,
    );
    composition = { 1: territory(1), 2: territory(2, { memberPartnerUuids: ['c9'] }) };
});

const input = (territoryId: number): CreatePlanInput => ({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    departmentErpId: 'ignored',
    territoryId,
    ownerAdministratorId: '7',
    basis: 'sales',
    kpiCodes: ['turnover'],
    createdByAdministratorId: '7',
});

const linesOf = (
    versionId: number,
): Promise<Array<{ kind: string; subjectId: string; amount: number }>> =>
    dataSource.query(
        `SELECT kind, "subjectId", amount::int AS amount FROM sales_plan_line WHERE "versionId" = $1 ORDER BY id`,
        [versionId],
    );

describe('territory plan creation', () => {
    it('takes the department from the territory and builds the lines and the snapshot from its composition', async () => {
        const { plan, version } = await plans.createPlan(ctx, input(1));
        expect(plan).toMatchObject({ departmentErpId: 'dept-1', territoryId: 1 });
        expect((await linesOf(version.id as number)).map(l => `${l.kind}:${l.subjectId}`)).toEqual([
            'department:dept-1',
            'head:head-2',
            'manager:mgr-3',
            'partner:c1',
            'partner:c2',
        ]);
        expect(version.snapshot).toMatchObject({
            territory: { id: '1', name: 'Territory 1', channel: 'b2b' },
            head: { administratorId: '2', erpId: 'head-2' },
            assignee: { administratorId: '3', erpId: 'mgr-3' },
            members: ['c1', 'c2'],
            composedOn: todayIso() > '2026-12-01' ? todayIso() : '2026-12-01',
            composition: { policy: 'FIXED' },
        });
    });

    it('creates no manager line when nobody is assigned on the period start', async () => {
        composition[1] = territory(1, { assigneeAdministratorId: null });
        const { version } = await plans.createPlan(ctx, input(1));
        expect((await linesOf(version.id as number)).map(l => l.kind)).toEqual([
            'department',
            'head',
        ]);
        expect(version.snapshot?.assignee).toBeNull();
    });

    it('allows two territories of one department in one period and refuses a second plan of one territory', async () => {
        await plans.createPlan(ctx, input(1));
        await plans.createPlan(ctx, input(2));
        await expect(plans.createPlan(ctx, input(1))).rejects.toMatchObject({
            extensions: { code: 'SALES_PLAN_PERIOD_OVERLAP' },
        });
    });

    it('does not follow later composition changes until a revision', async () => {
        const { version } = await plans.createPlan(ctx, input(1));
        composition[1] = territory(1, {
            memberPartnerUuids: ['c1', 'c2', 'c3'],
            assigneeAdministratorId: '4',
        });
        expect((await linesOf(version.id as number)).map(l => l.subjectId)).toEqual([
            'dept-1',
            'head-2',
            'mgr-3',
            'c1',
            'c2',
        ]);
    });
});

describe('territory plan revision', () => {
    it('re-takes the composition on the revision date and keeps the amounts of lines that stay', async () => {
        const { plan, version } = await plans.createPlan(ctx, input(1));
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 500, "targetAmount" = 500 WHERE "versionId" = $1 AND "subjectId" = 'c1'`,
            [version.id],
        );
        await lifecycle.cancelDraft(ctx, version.id as number);
        composition[1] = territory(1, {
            memberPartnerUuids: ['c1', 'c3'],
            assigneeAdministratorId: '4',
            headAdministratorId: '6',
        });

        const next = await plans.revise(ctx, plan.id as number, null, '7');
        const lines = await linesOf(next.id as number);
        expect(lines.find(l => l.kind === 'head')?.subjectId).toBe('head-6');
        expect(lines.find(l => l.kind === 'manager')?.subjectId).toBe('mgr-4');
        expect(lines.filter(l => l.kind === 'partner').map(l => l.subjectId)).toEqual(['c1', 'c3']);
        expect(lines.find(l => l.subjectId === 'c1')?.amount).toBe(500);
        expect(next.snapshot?.members).toEqual(['c1', 'c3']);
        const submitted = await lifecycle.submit(ctx, next.id as number, {
            method: 'manual',
            filters: {},
            baseline: null,
        });
        expect(submitted.snapshot?.members).toEqual(['c1', 'c3']);
        expect((await linesOf(version.id as number)).map(l => l.subjectId)).toContain('c2');
    });

    it('creates only the department line when the head has no ERP id', async () => {
        composition[1] = territory(1, { headAdministratorId: '5' });
        const { version } = await plans.createPlan(ctx, input(1));
        expect(version.snapshot?.head).toEqual({ administratorId: '5', erpId: null });
        expect((await linesOf(version.id as number)).map(l => l.kind)).toEqual(['department']);
    });
});
