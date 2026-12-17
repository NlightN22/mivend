import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { SYSTEM_MODEL_CODE, seedPlanningModels } from '../../planning-model/planning-model-seed';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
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
import type { LineDraft } from '../../line-tree';
import type { DecisionOutcome } from '../../types';
import { SalesPlanLifecycleService, type DecisionResult } from '../../sales-plan-lifecycle.service';
import { versionAllocation } from '../../plan-version-allocation';
import { SalesPlanService, type CreatePlanInput } from '../../sales-plan.service';

// Real Postgres: the partial unique indexes and the plan lock exist only at the database level.
let dataSource: DataSource;
let plans: SalesPlanService;
let lifecycle: SalesPlanLifecycleService;
let sequence = 0;

const { schema, extra } = testSchemaOptions('sales_plan');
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
    const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
    plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        {} as never,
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
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion")
         VALUES ('turnover', 'Turnover', true, 2), ('margin', 'Margin', false, 1)`,
    );
});

const input = (department = 'dept-1'): CreatePlanInput => ({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    departmentErpId: department,
    ownerAdministratorId: '7',
    basis: 'sales' as const,
    kpiCodes: ['turnover', 'margin'],
    createdByAdministratorId: '7',
});

const line = (over: Partial<LineDraft> & Pick<LineDraft, 'key'>): LineDraft => ({
    parentKey: null,
    kind: 'department',
    subjectId: over.key,
    metric: 'turnover',
    targetAmount: 1000,
    proposalAmount: null,
    amount: 1000,
    ...over,
});

const tree = [
    line({ key: 'dept' }),
    line({ key: 'head', parentKey: 'dept', kind: 'head', amount: 600, targetAmount: 600 }),
    line({ key: 'mgr', parentKey: 'head', kind: 'manager', amount: 600, targetAmount: 600 }),
    line({ key: 'cust', parentKey: 'mgr', kind: 'partner', amount: 250, targetAmount: 250 }),
];

const snapshot = { method: 'manual' as const, filters: { region: 'north' }, baseline: null };

async function submitted(department = 'dept-1'): Promise<{ plan: SalesPlan; v: SalesPlanVersion }> {
    const { plan, version } = await plans.createPlan(ctx, input(department));
    await plans.saveLines(ctx, version.id as number, tree);
    const v = await lifecycle.submit(ctx, version.id as number, snapshot);
    return { plan, v };
}

const decide = (v: SalesPlanVersion, outcome: DecisionOutcome): Promise<DecisionResult> =>
    lifecycle.applyDecision(ctx, {
        versionId: v.id as number,
        entityVersion: v.versionNumber,
        outcome,
        decidedBy: 'approver-1',
    });

const statuses = async (planId: number): Promise<string[]> =>
    (
        await dataSource.query(
            `SELECT status FROM sales_plan_version WHERE "planId" = $1 ORDER BY "versionNumber"`,
            [planId],
        )
    ).map((r: { status: string }) => r.status);

describe('plan creation and lines', () => {
    it('creates a plan with a numbered first draft', async () => {
        const { plan, version } = await plans.createPlan(ctx, input());
        expect(plan.number).toBe('0010000001');
        expect(plan.uuid).toBeTruthy();
        expect(version).toMatchObject({ versionNumber: 1, status: 'draft', basis: 'sales' });
    });

    it('puts a new plan on the system territory model', async () => {
        await seedPlanningModels((sql, params) => dataSource.query(sql, params));
        const { plan } = await plans.createPlan(ctx, input());
        const [model] = await dataSource.query('SELECT id FROM planning_model WHERE code = $1', [
            SYSTEM_MODEL_CODE,
        ]);
        expect(plan.modelId).toBe(model.id);
    });

    it('refuses a second plan of the same department and period', async () => {
        await plans.createPlan(ctx, input());
        await expect(plans.createPlan(ctx, input())).rejects.toThrow();
        await expect(plans.createPlan(ctx, input('dept-2'))).resolves.toBeTruthy();
    });

    it('refuses a period that ends before it starts', async () => {
        await expect(
            plans.createPlan(ctx, {
                ...input(),
                periodStart: '2026-12-31',
                periodEnd: '2026-12-01',
            }),
        ).rejects.toThrow(/ends before/);
    });

    it('stores the tree and reports the unallocated remainder per line', async () => {
        const { version } = await plans.createPlan(ctx, input());
        await plans.saveLines(ctx, version.id as number, tree);
        const allocation = await versionAllocation(
            createTestConnection(dataSource),
            ctx,
            version.id as number,
        );
        const lines: SalesPlanLine[] = await dataSource.getRepository(SalesPlanLine).find();
        const idOf = (subject: string): number =>
            lines.find(l => l.subjectId === subject)!.id as number;
        expect(allocation.get(idOf('dept'))).toEqual({
            allocated: 600,
            reserve: 0,
            remainder: 400,
        });
        expect(allocation.get(idOf('head'))).toEqual({ allocated: 600, reserve: 0, remainder: 0 });
        expect(allocation.get(idOf('mgr'))).toEqual({ allocated: 250, reserve: 0, remainder: 350 });
        expect(lines.find(l => l.subjectId === 'mgr')!.parentLineId).toBe(idOf('head'));
    });

    it('stores a level wider than one INSERT can bind in chunks', async () => {
        const { version } = await plans.createPlan(ctx, input());
        const customers = Array.from({ length: 9000 }, (_, i) =>
            line({ key: `c${i}`, parentKey: 'mgr', kind: 'partner', amount: 1, targetAmount: 1 }),
        );
        await plans.saveLines(ctx, version.id as number, [
            line({ key: 'dept', amount: 9000, targetAmount: 9000 }),
            line({
                key: 'head',
                parentKey: 'dept',
                kind: 'head',
                amount: 9000,
                targetAmount: 9000,
            }),
            line({
                key: 'mgr',
                parentKey: 'head',
                kind: 'manager',
                amount: 9000,
                targetAmount: 9000,
            }),
            ...customers,
        ]);
        expect(await dataSource.getRepository(SalesPlanLine).count()).toBe(9003);
    });

    it('does not sum a ratio measure', async () => {
        const { version } = await plans.createPlan(ctx, input());
        await plans.saveLines(ctx, version.id as number, [
            line({ key: 'dept', metric: 'margin' }),
            line({ key: 'm', parentKey: 'dept', kind: 'head', metric: 'margin', amount: 5 }),
        ]);
        expect(
            (await versionAllocation(createTestConnection(dataSource), ctx, version.id as number))
                .size,
        ).toBe(0);
    });

    it('replaces the lines of a draft as a whole', async () => {
        const { version } = await plans.createPlan(ctx, input());
        await plans.saveLines(ctx, version.id as number, tree);
        await plans.saveLines(ctx, version.id as number, [line({ key: 'only' })]);
        expect(await dataSource.getRepository(SalesPlanLine).count()).toBe(1);
    });

    it('keeps the old lines when the new tree is invalid or has an unknown measure', async () => {
        const { version } = await plans.createPlan(ctx, input());
        await plans.saveLines(ctx, version.id as number, tree);
        await expect(
            plans.saveLines(ctx, version.id as number, [line({ key: 'a', kind: 'manager' })]),
        ).rejects.toThrow();
        await expect(
            plans.saveLines(ctx, version.id as number, [line({ key: 'a', metric: 'nope' })]),
        ).rejects.toThrow(/Unknown plan metric/);
        expect(await dataSource.getRepository(SalesPlanLine).count()).toBe(4);
    });
});

describe('lifecycle', () => {
    it('freezes the snapshot with the KPI definitions picked at creation and locks the draft', async () => {
        const { v } = await submitted();
        expect(v.status).toBe('submitted');
        expect(v.snapshot).toEqual({
            ...snapshot,
            composition: {
                modelUuid: expect.any(String),
                policy: 'FIXED',
                kpiVersions: { margin: 1, turnover: 2 },
            },
            sets: {},
            kpis: {
                turnover: {
                    name: 'Turnover',
                    unit: 'money',
                    additive: true,
                    factSource: null,
                    definitionVersion: 2,
                    filters: [],
                },
                margin: {
                    name: 'Margin',
                    unit: 'money',
                    additive: false,
                    factSource: null,
                    definitionVersion: 1,
                    filters: [],
                },
            },
        });
        await expect(plans.saveLines(ctx, v.id as number, tree)).rejects.toThrow(/draft/);
    });

    it('does not submit an empty plan or a version twice', async () => {
        const { version } = await plans.createPlan(ctx, input());
        await expect(lifecycle.submit(ctx, version.id as number, snapshot)).rejects.toThrow(
            /empty/,
        );
        const { v } = await submitted('dept-2');
        await expect(lifecycle.submit(ctx, v.id as number, snapshot)).rejects.toThrow(/cannot go/);
    });

    it('approves: the version becomes the effective one', async () => {
        const { plan, v } = await submitted();
        expect(await decide(v, 'approved')).toEqual({ applied: true });
        const reloaded = await dataSource.getRepository(SalesPlan).findOneByOrFail({ id: plan.id });
        expect(reloaded.effectiveVersionId).toBe(v.id);
        const version = await dataSource
            .getRepository(SalesPlanVersion)
            .findOneByOrFail({ id: v.id });
        expect(version).toMatchObject({ status: 'approved', decidedBy: 'approver-1' });
    });

    it('ignores a decision for another version number or one that is not waiting', async () => {
        const { v } = await submitted();
        expect(
            await lifecycle.applyDecision(ctx, {
                versionId: v.id as number,
                entityVersion: 9,
                outcome: 'approved',
                decidedBy: 'x',
            }),
        ).toEqual({ applied: false, reason: 'stale-version' });
        await decide(v, 'rejected');
        expect(await decide(v, 'approved')).toEqual({ applied: false, reason: 'not-submitted' });
    });

    it('opens a new draft from a returned version without a justification', async () => {
        const { plan, v } = await submitted();
        await decide(v, 'returned');
        const next = await plans.revise(ctx, plan.id as number, null, '7');
        expect(next).toMatchObject({ versionNumber: 2, status: 'draft', previousVersionId: v.id });
        expect(
            await dataSource.getRepository(SalesPlanLine).countBy({ versionId: next.id as number }),
        ).toBe(tree.length);
    });

    it('revises an approved plan only with a justification and keeps the old one effective', async () => {
        const { plan, v } = await submitted();
        await decide(v, 'approved');
        await expect(plans.revise(ctx, plan.id as number, ' ', '7')).rejects.toThrow(
            /justification/,
        );
        const next = await plans.revise(ctx, plan.id as number, 'Demand grew', '7');
        const reloaded = await dataSource.getRepository(SalesPlan).findOneByOrFail({ id: plan.id });
        expect(reloaded.effectiveVersionId).toBe(v.id);
        expect(await statuses(plan.id as number)).toEqual(['approved', 'draft']);
        expect(next.justification).toBe('Demand grew');
    });

    it('supersedes the effective version when the revision is approved', async () => {
        const { plan, v } = await submitted();
        await decide(v, 'approved');
        const next = await plans.revise(ctx, plan.id as number, 'Demand grew', '7');
        const second = await lifecycle.submit(ctx, next.id as number, snapshot);
        await decide(second, 'approved');
        expect(await statuses(plan.id as number)).toEqual(['superseded', 'approved']);
        const reloaded = await dataSource.getRepository(SalesPlan).findOneByOrFail({ id: plan.id });
        expect(reloaded.effectiveVersionId).toBe(second.id);
    });

    it('refuses a revision while one is open', async () => {
        const { plan } = await submitted();
        await expect(plans.revise(ctx, plan.id as number, 'x', '7')).rejects.toThrow(
            /open version/,
        );
    });

    it('revises from the latest version even when an older one is approved', async () => {
        const { plan, v } = await submitted();
        await decide(v, 'approved');
        const draft = await plans.revise(ctx, plan.id as number, 'Demand grew', '7');
        await plans.saveLines(ctx, draft.id as number, [
            line({ key: 'edited', amount: 5, targetAmount: 5 }),
        ]);
        const second = await lifecycle.submit(ctx, draft.id as number, snapshot);
        await decide(second, 'returned');
        const third = await plans.revise(ctx, plan.id as number, null, '7');
        expect(third).toMatchObject({
            versionNumber: 3,
            previousVersionId: second.id,
            justification: 'Demand grew',
        });
        const copied: SalesPlanLine[] = await dataSource
            .getRepository(SalesPlanLine)
            .findBy({ versionId: third.id as number });
        expect(copied.map(l => l.subjectId)).toEqual(['edited']);
        const reloaded = await dataSource.getRepository(SalesPlan).findOneByOrFail({ id: plan.id });
        expect(reloaded.effectiveVersionId).toBe(v.id);
    });

    it('lets a plan whose version was rejected be revised, so its period is never stuck', async () => {
        const { plan, v } = await submitted();
        await decide(v, 'rejected');
        const next = await plans.revise(ctx, plan.id as number, null, '7');
        expect(next).toMatchObject({ versionNumber: 2, status: 'draft' });
        expect(await statuses(plan.id as number)).toEqual(['rejected', 'draft']);
    });

    it('lets a withdrawn draft be revised and refuses to withdraw anything else', async () => {
        const { plan, version } = await plans.createPlan(ctx, input());
        await lifecycle.cancelDraft(ctx, version.id as number);
        expect(await statuses(plan.id as number)).toEqual(['cancelled']);
        const next = await plans.revise(ctx, plan.id as number, null, '7');
        expect(next.versionNumber).toBe(2);
        await expect(lifecycle.cancelDraft(ctx, version.id as number)).rejects.toThrow(/draft/);
        const { v } = await submitted('dept-9');
        await expect(lifecycle.cancelDraft(ctx, v.id as number)).rejects.toThrow(/draft/);
    });
});

describe('concurrent writers', () => {
    it('applies exactly one of two simultaneous decisions on the same version', async () => {
        const { plan, v } = await submitted();
        const results = await Promise.all([decide(v, 'approved'), decide(v, 'rejected')]);
        expect(results.filter(r => r.applied)).toHaveLength(1);
        const [status] = await statuses(plan.id as number);
        expect(['approved', 'rejected']).toContain(status);
    });

    it('opens one draft when two revisions race', async () => {
        const { plan, v } = await submitted();
        await decide(v, 'approved');
        const outcomes = await Promise.allSettled([
            plans.revise(ctx, plan.id as number, 'a', '7'),
            plans.revise(ctx, plan.id as number, 'b', '8'),
        ]);
        expect(outcomes.filter(o => o.status === 'fulfilled')).toHaveLength(1);
        expect(await statuses(plan.id as number)).toEqual(['approved', 'draft']);
    });

    it('never leaves two approved versions of one plan', async () => {
        const { plan, v } = await submitted();
        await decide(v, 'approved');
        const next = await plans.revise(ctx, plan.id as number, 'a', '7');
        const second = await lifecycle.submit(ctx, next.id as number, snapshot);
        await Promise.all([decide(second, 'approved'), decide(second, 'approved')]);
        const approved = (await statuses(plan.id as number)).filter(s => s === 'approved');
        expect(approved).toHaveLength(1);
    });
});
