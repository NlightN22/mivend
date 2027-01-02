import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import type { TerritoryCompositionDto } from '@mivend/plugin-territories';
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

// Real Postgres: a territory never gets two live plans over one day; the lock and the check decide it.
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

const { schema, extra } = testSchemaOptions('sales_plan_territory_period');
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

const month = (from: string, to: string, territoryId = 1): CreatePlanInput => ({
    ...input(territoryId),
    periodStart: from,
    periodEnd: to,
});
const december = (): CreatePlanInput => month('2026-12-01', '2026-12-31');
const quarter = (): CreatePlanInput => month('2026-10-01', '2026-12-31');
const overlap = { extensions: { code: 'SALES_PLAN_PERIOD_OVERLAP' } };

const decide = async (
    versionId: number,
    outcome: 'approved' | 'returned' | 'rejected',
): Promise<void> => {
    await lifecycle.submit(ctx, versionId, { method: 'manual', filters: {}, baseline: null });
    await lifecycle.applyDecision(ctx, { versionId, entityVersion: 1, outcome, decidedBy: 'boss' });
};

describe('one live plan per territory and day', () => {
    it('refuses an overlapping period and names the plan that holds it', async () => {
        const { plan } = await plans.createPlan(ctx, december());
        for (const clash of [december(), quarter(), month('2026-12-31', '2027-01-30')]) {
            await expect(plans.createPlan(ctx, clash)).rejects.toMatchObject({
                extensions: {
                    code: 'SALES_PLAN_PERIOD_OVERLAP',
                    planNumber: plan.number,
                    periodStart: '2026-12-01',
                    periodEnd: '2026-12-31',
                },
            });
        }
        await expect(
            plans.createPlan(ctx, month('2027-01-01', '2027-01-31')),
        ).resolves.toBeTruthy();
        await expect(
            plans.createPlan(ctx, month('2026-12-01', '2026-12-31', 2)),
        ).resolves.toBeTruthy();
    });

    it.each(['approved', 'returned'] as const)('a plan with a %s version blocks', async outcome => {
        const { version } = await plans.createPlan(ctx, december());
        await decide(version.id as number, outcome);
        await expect(plans.createPlan(ctx, quarter())).rejects.toMatchObject(overlap);
    });

    it('a withdrawn or rejected plan does not block, the identical period included', async () => {
        const first = await plans.createPlan(ctx, december());
        await lifecycle.cancelDraft(ctx, first.version.id as number);
        const second = await plans.createPlan(ctx, december());
        await decide(second.version.id as number, 'rejected');
        await expect(plans.createPlan(ctx, december())).resolves.toBeTruthy();
    });

    it('refuses to revive a closed plan beside a live one', async () => {
        const first = await plans.createPlan(ctx, december());
        await lifecycle.cancelDraft(ctx, first.version.id as number);
        const second = await plans.createPlan(ctx, quarter());
        await expect(plans.revise(ctx, first.plan.id as number, null, '7')).rejects.toMatchObject({
            extensions: { planNumber: second.plan.number },
        });
        await lifecycle.cancelDraft(ctx, second.version.id as number);
        await expect(plans.revise(ctx, first.plan.id as number, null, '7')).resolves.toBeTruthy();
    });

    it('keeps live plans that overlapped before the rule revisable', async () => {
        const first = await plans.createPlan(ctx, december());
        const second = await plans.createPlan(ctx, month('2027-01-01', '2027-01-31'));
        await dataSource.query(`UPDATE sales_plan SET "periodStart" = '2026-12-15' WHERE id = $1`, [
            second.plan.id,
        ]);
        await decide(first.version.id as number, 'approved');
        await decide(second.version.id as number, 'returned');
        for (const { plan } of [first, second]) {
            await expect(plans.revise(ctx, plan.id as number, 'why', '7')).resolves.toBeTruthy();
        }
    });

    it('lets one of two concurrent overlapping creations win', async () => {
        const results = await Promise.allSettled([
            plans.createPlan(ctx, december()),
            plans.createPlan(ctx, quarter()),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: overlap });
    });

    it('lets only one of a revival and an overlapping creation win', async () => {
        const first = await plans.createPlan(ctx, december());
        await lifecycle.cancelDraft(ctx, first.version.id as number);
        const results = await Promise.allSettled([
            plans.revise(ctx, first.plan.id as number, null, '7'),
            plans.createPlan(ctx, quarter()),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    });
});
