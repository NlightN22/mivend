import { AllocationReserveService } from '../../allocation-reserve.service';
import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, ForbiddenError } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    Department,
    EmployeeManager,
    ReportingHierarchyService,
} from '@mivend/plugin-access-control';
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
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import type { LineDraft } from '../../line-tree';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { PlanPartRequestPort } from '../../plan-part-request.port';
import {
    SalesPlanPartDecisionService,
    type PartDecisionResult,
} from '../../sales-plan-part-decision.service';
import { SalesPlanPartService } from '../../sales-plan-part.service';
import { SalesPlanDepartmentsService } from '../../sales-plan-departments.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';
import { SalesPlanService } from '../../sales-plan.service';

// Real Postgres: who sees and changes which line is decided by SQL over the plan tree and by the plan lock.
let dataSource: DataSource;
let plans: SalesPlanService;
let lifecycle: SalesPlanLifecycleService;
let read: SalesPlanReadService;
let linesService: SalesPlanLinesService;
let writer: SalesPlanLineWriterService;
let write: SalesPlanWriteService;
let departments: SalesPlanDepartmentsService;
let parts: SalesPlanPartService;
let decisions: SalesPlanPartDecisionService;
let scope: PlanScope;
let sequence = 0;
let visiblePartners: string[] = [];
const enqueued: number[] = [];

const { schema, extra } = testSchemaOptions('sales_plan_access');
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
    SalesPlanPart,
    SalesSliceSet,
    SalesSliceSetMember,
    SalesSliceSetRule,
    Department,
    EmployeeManager,
];

const OWNER = '7';
const person = (
    kind: PlanScope['kind'],
    administratorId: string,
    erpId: string,
    team: Record<string, string> = {},
): PlanScope => ({
    kind,
    administratorId,
    callerErpId: erpId,
    readErpIds: new Set([erpId, ...Object.keys(team)]),
    teamErpIds: new Set(kind === 'team' ? [erpId, ...Object.keys(team)] : []),
    teamAdministratorIds: kind === 'team' ? [administratorId, ...Object.values(team)] : [],
});
const scopes = {
    manager: (): PlanScope => person('own', '9', 'mgr-1'),
    head: (): PlanScope => person('team', '8', 'head-1', { 'mgr-1': '9', 'mgr-2': '13' }),
    owner: (): PlanScope =>
        person('team', OWNER, 'boss', {
            'head-1': '8',
            'head-2': '12',
            'mgr-1': '9',
            'mgr-2': '13',
            'mgr-3': '14',
            'sub-1': '15',
        }),
    manager2: (): PlanScope => person('own', '11', 'mgr-2'),
    head2: (): PlanScope => person('team', '12', 'head-2', { 'mgr-3': '14' }),
    manager3: (): PlanScope => person('own', '10', 'mgr-3'),
    parentHead: (): PlanScope =>
        person('team', '5', 'boss-0', { boss: OWNER, 'head-1': '8', 'head-2': '12' }),
    director: (): PlanScope => person('all', '1', 'director'),
    stranger: (): PlanScope => person('own', '99', 'mgr-99'),
};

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
    const scopeService = { resolve: async () => scope } as never;
    const names = {
        subjects: async () => new Map(),
        departments: async () => new Map(),
        administratorsById: async () => new Map([['7', 'Boss Owner']]),
    } as never;
    plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        {} as never,
        {} as never,
    );
    lifecycle = new SalesPlanLifecycleService(connection);
    read = new SalesPlanReadService(connection, scopeService, names);
    linesService = new SalesPlanLinesService(
        connection,
        scopeService,
        names,
        read,
        new AllocationReserveService(connection),
    );
    const guard = {
        assertVisible: async (_ctx: unknown, ids: readonly string[]) => {
            if (ids.some(id => !visiblePartners.includes(id))) throw new ForbiddenError();
        },
    } as never;
    const port = new PlanPartRequestPort();
    port.register(async (_ctx, partId) => {
        enqueued.push(partId);
    });
    parts = new SalesPlanPartService(
        connection,
        scopeService,
        linesService,
        names,
        port,
        {
            acknowledge: async () => undefined,
        } as never,
        { assertUnchanged: async () => undefined } as never,
        new AllocationReserveService(connection),
    );
    decisions = new SalesPlanPartDecisionService(connection, lifecycle);
    writer = new SalesPlanLineWriterService(connection, scopeService, read, guard, parts);
    departments = new SalesPlanDepartmentsService(
        connection,
        scopeService,
        read,
        {
            getOwnDepartmentId: async () => 'dept-1',
        } as never,
        new ReportingHierarchyService(connection),
    );
    write = new SalesPlanWriteService(
        connection,
        plans,
        lifecycle,
        scopeService,
        read,
        { getOwnDepartmentId: async () => 'dept-1' } as never,
        guard,
        parts,
        {} as never,
        names,
        departments,
        { createIfCompany: async () => null } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    enqueued.length = 0;
    visiblePartners = ['partner-1', 'partner-2', 'partner-3', 'partner-8', 'partner-9'];
    scope = scopes.owner();
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_plan_part, sales_slice_set, sales_slice_set_member, sales_slice_set_rule, department, employee_manager RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion", "factSource") VALUES ('turnover', 'Turnover', true, 1, 'turnover')`,
    );
    await dataSource.query(
        `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES
         ('dept-0', 'Parent', NULL, true), ('dept-1', 'Sales', 'dept-0', true),
         ('dept-sub', 'Sub', 'dept-1', true), ('dept-off', 'Off', NULL, false)`,
    );
    await dataSource.query(
        `INSERT INTO employee_manager ("erpId", "managerErpIds", "departmentErpId") VALUES
         ('head-1', '{boss}', 'dept-1'), ('sub-1', '{head-1}', 'dept-sub'),
         ('far-1', '{boss-0}', 'dept-0')`,
    );
});

const row = (
    key: string,
    parentKey: string | null,
    kind: LineDraft['kind'],
    amount: number,
): LineDraft => ({
    key,
    parentKey,
    kind,
    subjectId: key,
    metric: 'turnover',
    targetAmount: amount,
    proposalAmount: null,
    amount,
});

// dept-1 > head-1 > mgr-1 > partner-1 and partner-8, mgr-1's colleague mgr-2 > partner-2; dept-1 > head-2 > mgr-3 > partner-3
const tree = [
    row('dept-1', null, 'department', 1000),
    row('head-1', 'dept-1', 'head', 600),
    row('mgr-1', 'head-1', 'manager', 300),
    row('partner-1', 'mgr-1', 'partner', 200),
    row('partner-8', 'mgr-1', 'partner', 100),
    row('mgr-2', 'head-1', 'manager', 300),
    row('partner-2', 'mgr-2', 'partner', 100),
    row('head-2', 'dept-1', 'head', 400),
    row('mgr-3', 'head-2', 'manager', 400),
    row('partner-3', 'mgr-3', 'partner', 100),
];

async function draft(department = 'dept-1'): Promise<{ planId: number; versionId: number }> {
    const { plan, version } = await plans.createPlan(ctx, {
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        departmentErpId: department,
        kpiCodes: ['turnover'],
        ownerAdministratorId: OWNER,
        basis: 'orders',
        createdByAdministratorId: OWNER,
    });
    await plans.saveLines(ctx, version.id as number, tree);
    return { planId: plan.id as number, versionId: version.id as number };
}

const idOf = async (subject: string): Promise<string> =>
    String(
        (
            await dataSource.query('SELECT id FROM sales_plan_line WHERE "subjectId" = $1', [
                subject,
            ])
        )[0].id,
    );
const amountOf = async (subject: string): Promise<number> =>
    Number(
        (
            await dataSource.query('SELECT amount FROM sales_plan_line WHERE "subjectId" = $1', [
                subject,
            ])
        )[0].amount,
    );
const up = (
    key: string,
    kind: LineDraft['kind'],
    amount: number,
    extra: Record<string, unknown> = {},
): Record<string, unknown> & {
    kind: LineDraft['kind'];
    subjectId: string;
    metric: string;
    targetAmount: number;
    amount: number;
    key: string;
} => ({
    key,
    kind,
    subjectId: key,
    metric: 'turnover',
    targetAmount: amount,
    amount,
    ...extra,
});
const changeUnder = async (
    versionId: number,
    parentSubject: string,
    upserts: Array<ReturnType<typeof up>>,
    removeSubjects: string[] = [],
): Promise<unknown> =>
    writer.changeUnder(
        ctx,
        versionId,
        Number(await idOf(parentSubject)),
        upserts as never,
        await Promise.all(removeSubjects.map(idOf)),
    );
const exists = async (subject: string): Promise<boolean> =>
    (await dataSource.query(`SELECT 1 FROM sales_plan_line WHERE "subjectId" = $1`, [subject]))
        .length > 0;
const seen = async (versionId: number, parent: number | null = null): Promise<string[]> =>
    (await linesService.lines(ctx, versionId, 'turnover', parent, {}, true)).map(l => l.subjectId);

describe('who sees the plan', () => {
    it('filters by department and department manager with in, notIn and Not specified (#416)', async () => {
        await draft('dept-1');
        await draft('dept-2');
        scope = scopes.owner();
        const total = async (filter: Record<string, unknown>): Promise<number> =>
            (await read.list(ctx, { filter }, true)).totalItems;
        expect(await total({ departmentErpId: { in: ['dept-1'] } })).toBe(1);
        expect(await total({ departmentErpId: { notIn: ['dept-1'] } })).toBe(1);
        expect(await total({ departmentErpId: { in: [''] } })).toBe(0);
        expect(await total({ departmentManagerId: { in: [OWNER] } })).toBe(2);
        expect(await total({ departmentManagerId: { notIn: [OWNER] } })).toBe(0);
        expect(await total({ departmentManagerId: { in: [''] } })).toBe(0);
    });

    it('matches the owner filter only on plans the caller reads whole (#416)', async () => {
        await draft();
        const total = async (s: PlanScope, filter: Record<string, unknown>): Promise<number> => {
            scope = s;
            return (await read.list(ctx, { filter }, true)).totalItems;
        };
        const byOwner = { departmentManagerId: { in: [OWNER] } };
        expect(await total(scopes.owner(), byOwner)).toBe(1);
        expect(await total(scopes.parentHead(), byOwner)).toBe(1);
        expect(await total(scopes.head(), byOwner)).toBe(0);
        expect(await total(scopes.manager(), byOwner)).toBe(0);
        expect(await total(scopes.manager(), { departmentManagerId: { notIn: [OWNER] } })).toBe(1);
    });

    it('lists it for its owner, the head and manager inside it and the head above, never for a stranger', async () => {
        await draft();
        const count = async (s: PlanScope): Promise<number> => {
            scope = s;
            return (await read.list(ctx, {}, true)).totalItems;
        };
        expect(await count(scopes.owner())).toBe(1);
        expect(await count(scopes.head())).toBe(1);
        expect(await count(scopes.manager())).toBe(1);
        expect(await count(scopes.parentHead())).toBe(1);
        expect(await count(scopes.director())).toBe(1);
        expect(await count(scopes.stranger())).toBe(0);
    });

    it('answers a stranger as if the plan did not exist: no plan, no versions, no lines, no counts', async () => {
        const { planId, versionId } = await draft();
        scope = scopes.stranger();
        expect(await read.plan(ctx, planId, true)).toBeNull();
        expect(await read.versions(ctx, planId)).toEqual([]);
        expect(await seen(versionId)).toEqual([]);
        const counts = await read.statusCounts(ctx, {});
        expect(counts.every(c => c.count === 0)).toBe(true);
        await expect(
            writer.propose(ctx, versionId, [{ lineId: '1', proposalAmount: 1 }]),
        ).rejects.toThrow();
    });
});

describe('who sees the owner of the plan', () => {
    it('shows the owner only to readers of the whole plan', async () => {
        const { planId } = await draft();
        for (const [s, whole] of [
            [scopes.owner, true],
            [scopes.parentHead, true],
            [scopes.director, true],
            [scopes.head, false],
            [scopes.manager, false],
        ] as const) {
            scope = s();
            const plan = await read.plan(ctx, planId, true);
            expect(plan?.ownerName, String(whole)).toBe(whole ? 'Boss Owner' : null);
            expect(plan?.ownerAdministratorId).toBe(whole ? OWNER : null);
        }
    });

    it('says whether the registry may offer to create a plan', async () => {
        for (const [s, expected] of [
            [scopes.owner, true],
            [scopes.director, true],
            [scopes.manager, false],
        ] as const) {
            scope = s();
            expect(await departments.canCreate(ctx, true)).toBe(expected);
        }
        scope = scopes.owner();
        expect(await departments.canCreate(ctx, false)).toBe(false);
    });
});

describe('which lines each person sees', () => {
    it('a manager sees the own line as the root with the customers, not head, department or colleagues', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        expect(await seen(versionId)).toEqual(['mgr-1']);
        expect(await seen(versionId, Number(await idOf('mgr-1')))).toEqual([
            'partner-1',
            'partner-8',
        ]);
        expect(await seen(versionId, Number(await idOf('head-1')))).toEqual([]);
    });

    it('a head sees the own head line and below, not a peer head or the department', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        expect(await seen(versionId)).toEqual(['head-1']);
        expect(await seen(versionId, Number(await idOf('head-1')))).toEqual(['mgr-1', 'mgr-2']);
        expect(await seen(versionId, Number(await idOf('head-2')))).toEqual([]);
    });

    it('the owner, the head of the parent department and the director see the whole plan', async () => {
        const { versionId } = await draft();
        for (const s of [scopes.owner(), scopes.parentHead(), scopes.director()]) {
            scope = s;
            expect(await seen(versionId)).toEqual(['dept-1']);
            expect(await seen(versionId, Number(await idOf('dept-1')))).toEqual([
                'head-1',
                'head-2',
            ]);
        }
    });

    it('pages after the level is cut and keeps the remainder inside the visible lines', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        const lines = await linesService.lines(
            ctx,
            versionId,
            'turnover',
            Number(await idOf('head-1')),
            { skip: 1, take: 1 },
            true,
        );
        expect(lines.map(l => l.subjectId)).toEqual(['mgr-2']);
        const [headLine] = await linesService.lines(ctx, versionId, 'turnover', null, {}, true);
        expect(headLine).toMatchObject({
            subjectId: 'head-1',
            allocated: 600,
            remainder: 0,
            editable: false,
            proposable: true,
        });
    });

    it('shows a revision diff only inside the visible lines', async () => {
        const { planId, versionId } = await draft();
        await lifecycle.cancelDraft(ctx, versionId);
        const second = await plans.revise(ctx, planId, null, OWNER);
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 350 WHERE "versionId" = $1 AND "subjectId" = 'mgr-2'`,
            [second.id],
        );
        scope = scopes.manager();
        expect(await linesService.versionDiff(ctx, versionId, second.id as number)).toEqual([]);
        scope = scopes.head();
        expect(
            (await linesService.versionDiff(ctx, versionId, second.id as number)).map(
                r => r.subjectId,
            ),
        ).toEqual(['mgr-2']);
    });
});

describe('what a manager may change', () => {
    it('edits customers under the own line and proposes on the own line', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await writer.updateLines(ctx, versionId, [
            { lineId: await idOf('partner-1'), amount: 250 },
        ]);
        await writer.propose(ctx, versionId, [
            { lineId: await idOf('mgr-1'), proposalAmount: 320 },
        ]);
        expect(await amountOf('partner-1')).toBe(250);
    });

    it('cannot change the target of the own line, a colleague, the head or the department', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('mgr-1'), amount: 999 }]),
        ).rejects.toThrow();
        for (const subject of ['mgr-2', 'head-1', 'dept-1']) {
            await expect(
                writer.updateLines(ctx, versionId, [{ lineId: await idOf(subject), amount: 1 }]),
            ).rejects.toThrow();
            await expect(
                writer.propose(ctx, versionId, [
                    { lineId: await idOf(subject), proposalAmount: 1 },
                ]),
            ).rejects.toThrow();
        }
        expect(await amountOf('mgr-1')).toBe(300);
    });

    it('adds a customer without losing the customers already there', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await changeUnder(versionId, 'mgr-1', [up('partner-9', 'partner', 150)]);
        expect(await exists('partner-1')).toBe(true);
        expect(await exists('partner-8')).toBe(true);
        expect(await exists('partner-9')).toBe(true);
    });

    it('edits an existing line by id and removes a line with what is below it, by id', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await changeUnder(versionId, 'mgr-1', [
            { ...up('partner-1', 'partner', 230), lineId: await idOf('partner-1') },
        ]);
        expect(await amountOf('partner-1')).toBe(230);
        await changeUnder(versionId, 'mgr-1', [], ['partner-1']);
        expect(await exists('partner-1')).toBe(false);
        expect(await exists('partner-8')).toBe(true);
        expect(await exists('mgr-1')).toBe(true);
    });

    it('cannot plan for a customer the caller does not see, or put a wrong kind under the own line', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await expect(
            changeUnder(versionId, 'mgr-1', [up('partner-77', 'partner', 1)]),
        ).rejects.toThrow();
        await expect(changeUnder(versionId, 'mgr-1', [up('mgr-8', 'manager', 1)])).rejects.toThrow(
            /cannot sit under/,
        );
        await expect(
            changeUnder(versionId, 'mgr-1', [
                { ...up('partner-1', 'manager', 5), lineId: await idOf('partner-1') },
            ]),
        ).rejects.toThrow();
        expect(await amountOf('partner-1')).toBe(200);
    });

    it('cannot change lines under a colleague, the head or the department, nor remove its own line, nor save or submit the plan', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        for (const subject of ['mgr-2', 'head-1', 'dept-1']) {
            await expect(
                changeUnder(versionId, subject, [up('partner-9', 'partner', 1)]),
            ).rejects.toThrow();
        }
        await expect(changeUnder(versionId, 'mgr-1', [], ['mgr-1'])).rejects.toThrow();
        await expect(changeUnder(versionId, 'mgr-1', [], ['partner-2'])).rejects.toThrow();
        await expect(
            changeUnder(versionId, 'mgr-1', [
                { ...up('partner-2', 'partner', 1), lineId: await idOf('partner-2') },
            ]),
        ).rejects.toThrow();
        await expect(write.saveLines(ctx, versionId, tree)).rejects.toThrow();
        await expect(write.submit(ctx, versionId)).rejects.toThrow();
        await expect(write.cancelDraft(ctx, versionId)).rejects.toThrow();
        await expect(
            write.create(ctx, {
                periodStart: new Date('2027-01-01'),
                periodEnd: new Date('2027-01-31'),
                basis: 'orders',
                kpiCodes: ['turnover'],
            }),
        ).rejects.toThrow();
        expect(await exists('partner-2')).toBe(true);
    });

    it('refuses an edit of a part that went up and an unknown line', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: '99999', amount: 1 }]),
        ).rejects.toThrow();
        await parts.submit(ctx, Number(await idOf('mgr-1')));
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('partner-1'), amount: 1 }]),
        ).rejects.toThrow(/submitted or approved/);
        await expect(
            changeUnder(versionId, 'mgr-1', [up('partner-9', 'partner', 1)]),
        ).rejects.toThrow(/submitted or approved/);
    });
});

describe('what a head may change', () => {
    it('sets the targets of the own managers and plans below them, not the own head target', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        await writer.updateLines(ctx, versionId, [
            { lineId: await idOf('mgr-1'), amount: 280 },
            { lineId: await idOf('mgr-2'), amount: 320 },
        ]);
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('head-1'), amount: 1 }]),
        ).rejects.toThrow();
        await writer.propose(ctx, versionId, [
            { lineId: await idOf('head-1'), proposalAmount: 650 },
        ]);
        await changeUnder(versionId, 'head-1', [up('mgr-5', 'manager', 90)], ['mgr-2']);
        expect(await exists('mgr-5')).toBe(true);
        expect(await exists('mgr-2')).toBe(false);
        expect(await exists('partner-2')).toBe(false);
        expect(await amountOf('mgr-1')).toBe(280);
    });

    it('cannot touch a peer head, the department or the plan as a whole', async () => {
        const { versionId } = await draft();
        scope = scopes.head();
        for (const subject of ['head-2', 'mgr-3', 'dept-1']) {
            await expect(
                writer.updateLines(ctx, versionId, [{ lineId: await idOf(subject), amount: 1 }]),
            ).rejects.toThrow();
        }
        await expect(
            changeUnder(versionId, 'head-2', [up('mgr-6', 'manager', 1)]),
        ).rejects.toThrow();
        await expect(write.saveLines(ctx, versionId, tree)).rejects.toThrow();
        await expect(write.submit(ctx, versionId)).rejects.toThrow();
    });
});

describe('what the owner and the director may change', () => {
    it('the plan owner changes any line including the top one, saves and submits', async () => {
        const { versionId } = await draft();
        scope = scopes.owner();
        await writer.updateLines(ctx, versionId, [{ lineId: await idOf('dept-1'), amount: 1100 }]);
        await write.saveLines(ctx, versionId, tree);
        await expect(write.submit(ctx, versionId)).rejects.toThrow(/approved first/);
    });

    it('the head of the plan owner reads but changes nothing', async () => {
        const { versionId } = await draft();
        scope = person('team', '5', 'boss-0', { boss: OWNER });
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('head-1'), amount: 1 }]),
        ).rejects.toThrow();
        await expect(write.submit(ctx, versionId)).rejects.toThrow();
    });

    it('the director changes and submits any plan', async () => {
        const { versionId } = await draft();
        scope = scopes.director();
        await writer.updateLines(ctx, versionId, [{ lineId: await idOf('mgr-3'), amount: 410 }]);
        await expect(write.submit(ctx, versionId)).rejects.toThrow(/approved first/);
        expect(await amountOf('mgr-3')).toBe(410);
    });
});

describe('creating a plan', () => {
    const period = {
        periodStart: new Date('2027-01-01'),
        periodEnd: new Date('2027-01-31'),
        basis: 'orders' as const,
        kpiCodes: ['turnover'],
    };

    it('is open to a head for the own department and the departments of the team, in their name', async () => {
        scope = scopes.owner();
        const id = await write.create(ctx, period);
        const [plan] = await dataSource.query(
            'SELECT "departmentErpId", "ownerAdministratorId" FROM sales_plan WHERE id = $1',
            [id],
        );
        expect(plan).toEqual({ departmentErpId: 'dept-1', ownerAdministratorId: OWNER });
        await expect(
            write.create(ctx, { ...period, departmentErpId: 'dept-sub' }),
        ).resolves.toBeTruthy();
    });

    it('refuses a department outside the team and a period that already has a plan', async () => {
        scope = scopes.owner();
        await expect(write.create(ctx, { ...period, departmentErpId: 'dept-0' })).rejects.toThrow();
        await write.create(ctx, period);
        await expect(write.create(ctx, period)).rejects.toThrow(/already has a plan/);
    });

    it('lets the director name any department and another owner', async () => {
        scope = scopes.director();
        const id = await write.create(ctx, {
            ...period,
            departmentErpId: 'dept-0',
            ownerAdministratorId: '55',
        });
        const [plan] = await dataSource.query(
            'SELECT "ownerAdministratorId" FROM sales_plan WHERE id = $1',
            [id],
        );
        expect(plan.ownerAdministratorId).toBe('55');
    });

    it('offers the departments of the reporting team with the plan of the period, none to a manager', async () => {
        await draft();
        scope = scopes.owner();
        const list = await departments.creatable(
            ctx,
            new Date('2026-12-01'),
            new Date('2026-12-31'),
        );
        expect(list.map(d => d.erpId)).toEqual(['dept-1', 'dept-sub']);
        expect(list[0]).toMatchObject({ planExists: true, existingPlanId: '1' });
        expect(list[1]).toMatchObject({ planExists: false, existingPlanId: null });
        scope = scopes.director();
        expect(
            (await departments.creatable(ctx, new Date('2026-12-01'), new Date('2026-12-31'))).map(
                d => d.erpId,
            ),
        ).toEqual(['dept-0', 'dept-1', 'dept-sub']);
        scope = scopes.manager();
        expect(
            await departments.creatable(ctx, new Date('2026-12-01'), new Date('2026-12-31')),
        ).toEqual([]);
    });
});

describe('departments of the reporting team', () => {
    it('reads them from the active rows of the team only, the own one first', async () => {
        await dataSource.query(
            `UPDATE employee_manager SET "isActive" = false WHERE "erpId" = 'far-1'`,
        );
        const found = await departments.teamDepartments(ctx, {
            ...scopes.owner(),
            teamErpIds: new Set(['head-1', 'sub-1', 'far-1', 'nobody']),
        });
        expect(found.sort()).toEqual(['dept-1', 'dept-sub']);
    });
});

describe('concurrent writers', () => {
    it('keeps the edits of a manager and of a head who change different lines of one plan at once', async () => {
        const { versionId } = await draft();
        const customer = await idOf('partner-1');
        const colleague = await idOf('mgr-2');
        scope = scopes.manager();
        const byManager = writer.updateLines(ctx, versionId, [{ lineId: customer, amount: 111 }]);
        scope = scopes.head();
        const byHead = writer.updateLines(ctx, versionId, [{ lineId: colleague, amount: 222 }]);
        await Promise.all([byManager, byHead]);
        expect(await amountOf('partner-1')).toBe(111);
        expect(await amountOf('mgr-2')).toBe(222);
    });
});

describe('partial upserts', () => {
    it('changes only the amounts that are sent and refuses a new line without both', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        await changeUnder(versionId, 'mgr-1', [
            {
                key: 'partner-1',
                kind: 'partner',
                subjectId: 'partner-1',
                metric: 'turnover',
                amount: 260,
                lineId: await idOf('partner-1'),
            } as never,
        ]);
        const [row] = await dataSource.query(
            `SELECT "targetAmount", amount FROM sales_plan_line WHERE "subjectId" = 'partner-1'`,
        );
        expect([Number(row.targetAmount), Number(row.amount)]).toEqual([200, 260]);
        await expect(
            changeUnder(versionId, 'mgr-1', [
                {
                    key: 'partner-9',
                    kind: 'partner',
                    subjectId: 'partner-9',
                    metric: 'turnover',
                    amount: 5,
                } as never,
            ]),
        ).rejects.toThrow(/target and an amount/);
    });
});

describe('more concurrent writers', () => {
    it('keeps a proposal and an edit of the same version when they run together', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        const proposal = writer.propose(ctx, versionId, [
            { lineId: await idOf('mgr-1'), proposalAmount: 700 },
        ]);
        scope = scopes.head();
        const edit = writer.updateLines(ctx, versionId, [
            { lineId: await idOf('mgr-2'), amount: 333 },
        ]);
        await Promise.all([proposal, edit]);
        expect(await amountOf('mgr-2')).toBe(333);
        const [{ proposalAmount }] = await dataSource.query(
            `SELECT "proposalAmount" FROM sales_plan_line WHERE "subjectId" = 'mgr-1'`,
        );
        expect(Number(proposalAmount)).toBe(700);
    });

    it('keeps the customers two managers under different heads add at the same time', async () => {
        const { versionId } = await draft();
        const under1 = Number(await idOf('mgr-1'));
        const under3 = Number(await idOf('mgr-3'));
        scope = scopes.manager();
        const first = writer.changeUnder(
            ctx,
            versionId,
            under1,
            [up('partner-9', 'partner', 10)] as never,
            [],
        );
        scope = scopes.manager3();
        const second = writer.changeUnder(
            ctx,
            versionId,
            under3,
            [up('partner-2', 'partner', 20)] as never,
            [],
        );
        await Promise.all([first, second]);
        expect(await exists('partner-9')).toBe(true);
        expect(
            (
                await dataSource.query(
                    `SELECT 1 FROM sales_plan_line WHERE "subjectId" = 'partner-2'`,
                )
            ).length,
        ).toBe(2);
    });

    it('keeps both when a manager adds a customer while the head edits another line', async () => {
        const { versionId } = await draft();
        scope = scopes.manager();
        const add = changeUnder(versionId, 'mgr-1', [up('partner-9', 'partner', 10)]);
        scope = scopes.head();
        const edit = writer.updateLines(ctx, versionId, [
            { lineId: await idOf('mgr-2'), amount: 222 },
        ]);
        await Promise.all([add, edit]);
        expect(await exists('partner-9')).toBe(true);
        expect(await amountOf('mgr-2')).toBe(222);
    });

    it('keeps both customers when two writers add under the same line at once', async () => {
        const { versionId } = await draft();
        scope = scopes.owner();
        const a = changeUnder(versionId, 'mgr-1', [up('partner-9', 'partner', 10)]);
        const b = changeUnder(versionId, 'mgr-1', [up('partner-3', 'partner', 10)]);
        await Promise.all([a, b]);
        expect(await exists('partner-9')).toBe(true);
        expect(await exists('partner-8')).toBe(true);
    });
});

describe('revising while a cancellation waits', () => {
    it('is not offered on the card until the cancellation is answered', async () => {
        const { planId, versionId } = await draft();
        await dataSource.query(`UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`, [
            versionId,
        ]);
        await dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $2 WHERE id = $1`, [
            planId,
            versionId,
        ]);
        const repo = dataSource.getRepository(SalesPlanCancellation);
        const pending = await repo.save(
            new SalesPlanCancellation({
                number: '1',
                planId,
                versionId,
                revision: 1,
                reason: 'Why',
                status: 'pending',
                initiatorAdministratorId: OWNER,
            }),
        );
        scope = scopes.owner();
        expect((await read.plan(ctx, planId, true))?.canRevise).toBe(false);
        await repo.update(pending.id as number, { status: 'rejected' });
        expect((await read.plan(ctx, planId, true))?.canRevise).toBe(true);
    });
});

describe('visibility follows the revision that is read', () => {
    async function revisedWithoutManager(): Promise<{
        planId: number;
        first: number;
        second: number;
    }> {
        const { planId, versionId } = await draft();
        await lifecycle.cancelDraft(ctx, versionId);
        const second = await plans.revise(ctx, planId, 'Why the plan changed', OWNER);
        scope = scopes.owner();
        await write.saveLines(
            ctx,
            second.id as number,
            tree.filter(line => !['mgr-1', 'partner-1', 'partner-8'].includes(line.key)),
        );
        return { planId, first: versionId, second: second.id as number };
    }

    it('drops a plan whose latest revision no longer has a line of the caller from the list, the card and the counts', async () => {
        const { planId, first, second } = await revisedWithoutManager();
        scope = scopes.manager();
        expect((await read.list(ctx, {}, true)).totalItems).toBe(0);
        expect(await read.plan(ctx, planId, true)).toBeNull();
        expect((await read.statusCounts(ctx, {})).every(c => c.count === 0)).toBe(true);
        expect(await seen(second)).toEqual([]);
        expect(await seen(first)).toEqual(['mgr-1']);
    });

    it('lists only the revisions that carry a line of the caller, all of them for the owner', async () => {
        const { planId, first } = await revisedWithoutManager();
        scope = scopes.manager();
        expect((await read.versions(ctx, planId)).map(v => v.id)).toEqual([String(first)]);
        scope = scopes.owner();
        expect(await read.versions(ctx, planId)).toHaveLength(2);
    });

    it('shows the justification only to readers of the whole plan', async () => {
        const { planId } = await revisedWithoutManager();
        scope = scopes.head();
        expect((await read.versions(ctx, planId)).every(v => v.justification === null)).toBe(true);
        for (const s of [scopes.owner(), scopes.parentHead(), scopes.director()]) {
            scope = s;
            expect((await read.versions(ctx, planId)).map(v => v.justification)).toContain(
                'Why the plan changed',
            );
        }
    });
});

describe('who proposes on which line', () => {
    it('the plan owner proposes only on the own lines, the director on any line', async () => {
        const { versionId } = await draft();
        scope = scopes.owner();
        await expect(
            writer.propose(ctx, versionId, [{ lineId: await idOf('mgr-2'), proposalAmount: 1 }]),
        ).rejects.toThrow();
        scope = scopes.director();
        await writer.propose(ctx, versionId, [{ lineId: await idOf('mgr-2'), proposalAmount: 1 }]);
    });
});

describe('partner lines in a whole-plan save', () => {
    it('refuses a partner the caller does not see, also for the owner', async () => {
        const { versionId } = await draft();
        scope = scopes.owner();
        await expect(
            write.saveLines(ctx, versionId, [...tree, row('partner-77', 'mgr-3', 'partner', 1)]),
        ).rejects.toThrow();
        expect(await exists('partner-77')).toBe(false);
    });
});

// The tree keeps open remainders for the reading tests; a submit needs them closed.
const reconciledDraft = async (): Promise<Awaited<ReturnType<typeof draft>>> => {
    const made = await draft();
    await dataSource.query(
        `UPDATE sales_plan_line SET amount = CASE "subjectId" WHEN 'partner-2' THEN 300 ELSE 400 END
         WHERE "subjectId" IN ('partner-2', 'partner-3')`,
    );
    return made;
};

const planNumber = async (): Promise<string> =>
    (await dataSource.query('SELECT number FROM sales_plan ORDER BY id LIMIT 1'))[0].number;
const versionStatus = async (id: number): Promise<string> =>
    (await dataSource.query('SELECT status FROM sales_plan_version WHERE id = $1', [id]))[0].status;
const partRow = async (subject: string): Promise<Record<string, unknown> | undefined> =>
    (
        await dataSource.query(
            `SELECT p.* FROM sales_plan_part p JOIN sales_plan_line l ON l.id = p."anchorLineId" WHERE l."subjectId" = $1`,
            [subject],
        )
    )[0];
const submitAs = async (s: () => PlanScope, subject: string): Promise<number> => {
    const anchor = Number(await idOf(subject));
    scope = s();
    return parts.submit(ctx, anchor);
};
const decide = async (
    subject: string,
    outcome: 'approved' | 'returned' | 'rejected' | 'cancelled',
    revision = 1,
    comment: string | null = null,
): Promise<PartDecisionResult> =>
    decisions.applyDecision(ctx, {
        partId: Number((await partRow(subject))?.id),
        revision,
        outcome,
        comment,
        decidedBy: 'approver',
    });

describe('submitting a part', () => {
    it('lets a manager submit the own part once: one row, one request, a number from the plan', async () => {
        await draft();
        const id = await submitAs(scopes.manager, 'mgr-1');
        await submitAs(scopes.manager, 'mgr-1');
        expect(enqueued).toEqual([id]);
        expect(await partRow('mgr-1')).toMatchObject({
            kind: 'manager',
            revision: 1,
            status: 'submitted',
            number: `${await planNumber()}-01-01`,
            submittedByAdministratorId: '9',
        });
    });

    it('refuses a money KPI with no fact source before anything is stored or queued, and says why', async () => {
        const { versionId } = await draft();
        await dataSource.query(
            `UPDATE sales_plan_version SET snapshot = jsonb_set(snapshot, '{kpis,turnover,factSource}', 'null')
             WHERE id = $1`,
            [versionId],
        );
        await expect(submitAs(scopes.manager, 'mgr-1')).rejects.toMatchObject({
            extensions: { code: 'PART_KPI_NOT_APPROVABLE' },
        });
        expect(enqueued).toEqual([]);
        expect(await partRow('mgr-1')).toBeUndefined();
        scope = scopes.manager();
        const listed = await parts.list(ctx, versionId, true);
        expect(listed.find(part => part.anchorSubjectId === 'mgr-1')).toMatchObject({
            canSubmit: false,
            blockedReason: 'KPI_NOT_APPROVABLE',
            status: 'draft',
        });
    });

    it('refuses a manager the head package, a colleague and the department, and a head the department', async () => {
        const { versionId } = await draft();
        for (const subject of ['head-1', 'mgr-2', 'dept-1']) {
            await expect(submitAs(scopes.manager, subject)).rejects.toThrow();
        }
        await expect(submitAs(scopes.head, 'dept-1')).rejects.toThrow();
        await expect(submitAs(scopes.head, 'head-2')).rejects.toThrow();
        expect(enqueued).toEqual([]);
        expect(await parts.hasParts(ctx, versionId)).toBe(false);
    });

    it('holds the head package until every manager with content is approved', async () => {
        await reconciledDraft();
        await expect(submitAs(scopes.head, 'head-1')).rejects.toThrow(/approved first/);
        await submitAs(scopes.manager, 'mgr-1');
        await submitAs(scopes.manager2, 'mgr-2');
        await expect(submitAs(scopes.head, 'head-1')).rejects.toThrow(/approved first/);
        await decide('mgr-1', 'approved');
        await decide('mgr-2', 'approved');
        await submitAs(scopes.head, 'head-1');
        expect(await partRow('head-1')).toMatchObject({ kind: 'head', status: 'submitted' });
    });

    it('refuses a part with nothing below its line and a part that already went up as approved', async () => {
        await reconciledDraft();
        await expect(submitAs(scopes.head2, 'head-2')).rejects.toThrow(/approved first/);
        await submitAs(scopes.manager3, 'mgr-3');
        await decide('mgr-3', 'approved');
        await expect(submitAs(scopes.manager3, 'mgr-3')).rejects.toThrow(/already approved/);
        await expect(submitAs(scopes.manager, 'partner-1')).rejects.toThrow();
    });

    it('refuses a whole-plan save and a withdrawal once parts exist', async () => {
        const { versionId } = await draft();
        await submitAs(scopes.manager, 'mgr-1');
        scope = scopes.owner();
        await expect(write.saveLines(ctx, versionId, tree)).rejects.toThrow(/one by one/);
        await expect(write.cancelDraft(ctx, versionId)).rejects.toThrow(/under approval/);
    });
});

describe('locking by a part', () => {
    it('locks the part lines while it is submitted or approved and unlocks them when it is returned', async () => {
        const { versionId } = await draft();
        await submitAs(scopes.manager, 'mgr-1');
        scope = scopes.head();
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('mgr-1'), amount: 1 }]),
        ).rejects.toThrow(/submitted or approved/);
        await decide('mgr-1', 'returned', 1, 'Fix the brands');
        await writer.updateLines(ctx, versionId, [{ lineId: await idOf('mgr-1'), amount: 310 }]);
        scope = scopes.manager();
        const own = (await parts.list(ctx, versionId, true)).find(
            p => p.anchorSubjectId === 'mgr-1',
        );
        expect(own).toMatchObject({
            status: 'returned',
            returnComment: 'Fix the brands',
            revision: 1,
        });
    });

    it('goes up again as the next revision after a return, and keeps the approved parts inside locked', async () => {
        const { versionId } = await draft();
        await submitAs(scopes.manager, 'mgr-1');
        await decide('mgr-1', 'returned', 1, 'Again');
        await submitAs(scopes.manager, 'mgr-1');
        expect(await partRow('mgr-1')).toMatchObject({ revision: 2, status: 'submitted' });
        expect(enqueued).toHaveLength(2);
        await decide('mgr-1', 'approved', 2);
        scope = scopes.head();
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('partner-1'), amount: 1 }]),
        ).rejects.toThrow(/submitted or approved/);
    });
});

describe('results of the approvals service', () => {
    it('ignores a result for another revision and for a part that is not waiting', async () => {
        await draft();
        await submitAs(scopes.manager, 'mgr-1');
        expect(await decide('mgr-1', 'approved', 7)).toEqual({
            applied: false,
            reason: 'stale-revision',
        });
        expect(await decide('mgr-1', 'cancelled', 7)).toEqual({
            applied: false,
            reason: 'stale-revision',
        });
        expect((await partRow('mgr-1'))?.status).toBe('submitted');
        expect(await decide('mgr-1', 'rejected', 1, 'No')).toEqual({ applied: true });
        expect(await decide('mgr-1', 'approved')).toEqual({
            applied: false,
            reason: 'not-submitted',
        });
        expect(await partRow('mgr-1')).toMatchObject({ status: 'rejected', returnComment: 'No' });
    });

    it('returns the part to its author when the service ends the current request as cancelled', async () => {
        const { versionId } = await reconciledDraft();
        await submitAs(scopes.manager, 'mgr-1');
        expect(await decide('mgr-1', 'cancelled')).toEqual({ applied: true });
        expect(await partRow('mgr-1')).toMatchObject({
            status: 'returned',
            returnComment: 'cancelled by the approvals service',
        });
        scope = scopes.manager();
        await writer.updateLines(ctx, versionId, [
            { lineId: await idOf('partner-1'), amount: 201 },
            { lineId: await idOf('partner-8'), amount: 99 },
        ]);
        await submitAs(scopes.manager, 'mgr-1');
        expect(await partRow('mgr-1')).toMatchObject({ status: 'submitted', revision: 2 });
    });

    it('approves the plan version when the department package is approved', async () => {
        const { planId, versionId } = await reconciledDraft();
        await submitAs(scopes.manager, 'mgr-1');
        await submitAs(scopes.manager2, 'mgr-2');
        await submitAs(scopes.manager3, 'mgr-3');
        for (const subject of ['mgr-1', 'mgr-2', 'mgr-3']) await decide(subject, 'approved');
        await submitAs(scopes.head, 'head-1');
        await submitAs(scopes.head2, 'head-2');
        await decide('head-1', 'approved');
        await decide('head-2', 'approved');
        await submitAs(scopes.owner, 'dept-1');
        expect(await versionStatus(versionId)).toBe('draft');
        await decide('dept-1', 'approved');
        expect(await versionStatus(versionId)).toBe('approved');
        const [plan] = await dataSource.query(
            'SELECT "effectiveVersionId" FROM sales_plan WHERE id = $1',
            [planId],
        );
        expect(plan.effectiveVersionId).toBe(versionId);
    });

    it('applies a result and a resubmit of the same part in either order to a consistent state', async () => {
        await draft();
        await submitAs(scopes.manager, 'mgr-1');
        await decide('mgr-1', 'returned', 1, 'Redo');
        const anchor = Number(await idOf('mgr-1'));
        scope = scopes.manager();
        const resubmit = parts.submit(ctx, anchor);
        const late = decide('mgr-1', 'approved', 1);
        await Promise.all([resubmit, late]);
        expect(await partRow('mgr-1')).toMatchObject({ status: 'submitted', revision: 2 });
    });

    it('lets a submit and an edit of the same line run together: the edit lands before the lock or is refused', async () => {
        const { versionId } = await draft();
        const anchor = Number(await idOf('mgr-1'));
        const customer = await idOf('partner-1');
        scope = scopes.manager();
        const submit = parts.submit(ctx, anchor);
        const edit = writer.updateLines(ctx, versionId, [{ lineId: customer, amount: 222 }]);
        const [sent, edited] = await Promise.allSettled([submit, edit]);
        expect(sent.status).toBe('fulfilled');
        if (edited.status === 'rejected') {
            expect(String(edited.reason)).toMatch(/submitted or approved/);
            expect(await amountOf('partner-1')).toBe(200);
        } else {
            expect(await amountOf('partner-1')).toBe(222);
        }
    });
});

describe('guards that share the plan lock', () => {
    it('either saves the whole plan or submits a part, never both: no part is left without its line', async () => {
        const { versionId } = await draft();
        const anchor = Number(await idOf('mgr-1'));
        scope = scopes.manager();
        const submit = parts.submit(ctx, anchor);
        scope = scopes.owner();
        const save = write.saveLines(ctx, versionId, tree);
        const [sent, saved] = await Promise.allSettled([submit, save]);
        expect([sent.status, saved.status].filter(status => status === 'fulfilled')).toHaveLength(
            1,
        );
        const part = await partRow('mgr-1');
        if (sent.status === 'fulfilled') {
            expect(String((saved as PromiseRejectedResult).reason)).toMatch(/one by one/);
            expect(part).toBeDefined();
        } else {
            expect(part).toBeUndefined();
        }
        expect(await exists('mgr-1')).toBe(true);
    });

    it('either withdraws the draft or submits a part, never both', async () => {
        const { versionId } = await draft();
        const anchor = Number(await idOf('mgr-1'));
        scope = scopes.manager();
        const submit = parts.submit(ctx, anchor);
        scope = scopes.owner();
        const cancel = write.cancelDraft(ctx, versionId);
        const [sent, cancelled] = await Promise.allSettled([submit, cancel]);
        expect(
            [sent.status, cancelled.status].filter(status => status === 'fulfilled'),
        ).toHaveLength(1);
        const part = await partRow('mgr-1');
        const status = await versionStatus(versionId);
        if (sent.status === 'fulfilled') {
            expect(status).toBe('draft');
            expect(part).toMatchObject({ status: 'submitted' });
        } else {
            expect(status).toBe('cancelled');
            expect(part).toBeUndefined();
        }
    });
});

describe('the reporting hierarchy, not the department (plan scope)', () => {
    const lineIds = async (versionId: number): Promise<string[]> => (await seen(versionId)).sort();

    it('a head sees and changes a subordinate of another department without a line of the own', async () => {
        const { planId, versionId } = await draft('dept-other');
        const boss = person('team', '30', 'boss-9', { 'head-2': '12', 'mgr-3': '14' });
        scope = boss;
        expect((await read.list(ctx, {}, true)).totalItems).toBe(1);
        expect(await read.plan(ctx, planId, true)).not.toBeNull();
        expect(await lineIds(versionId)).toEqual(['head-2']);
        await writer.updateLines(ctx, versionId, [{ lineId: await idOf('mgr-3'), amount: 405 }]);
        expect(await amountOf('mgr-3')).toBe(405);
    });

    it('a non-subordinate in the same department sees nothing of the others', async () => {
        const { versionId } = await draft();
        scope = scopes.manager2();
        expect(await seen(versionId)).toEqual(['mgr-2']);
        await expect(
            writer.updateLines(ctx, versionId, [{ lineId: await idOf('partner-1'), amount: 1 }]),
        ).rejects.toThrow();
        scope = scopes.manager3();
        expect(await seen(versionId)).toEqual(['mgr-3']);
    });

    it('follows a deep chain and falls back to the own lines without a hierarchy', async () => {
        const { versionId } = await draft('dept-other');
        scope = person('team', '31', 'top', {
            'head-1': '8',
            'mgr-1': '9',
            'mgr-2': '13',
            'head-2': '12',
            'mgr-3': '14',
        });
        expect(await lineIds(versionId)).toEqual(['head-1', 'head-2']);
        scope = person('team', '32', 'mgr-3');
        expect(await seen(versionId)).toEqual(['mgr-3']);
        scope = person('team', '33', 'nobody');
        expect(await seen(versionId)).toEqual([]);
    });

    it('lists only the plans owned or carrying lines of the own team', async () => {
        await draft('dept-other');
        scope = person('team', '34', 'unrelated', { 'x-1': '35' });
        expect((await read.list(ctx, {}, true)).totalItems).toBe(0);
        scope = scopes.parentHead();
        expect((await read.list(ctx, {}, true)).totalItems).toBe(1);
    });
});
