import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, ForbiddenError, UserInputError } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department, EmployeeManager } from '@mivend/plugin-access-control';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { AllocationReserveService } from '../../allocation-reserve.service';
import { CompanyDirectoryService } from '../../company-directory.service';
import { CompanyPlanCreateService } from '../../company-plan-create.service';
import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import type { LineDraft } from '../../line-tree';
import { PlanPartRequestPort } from '../../plan-part-request.port';
import {
    SYSTEM_FINANCIAL_CODE,
    seedPlanningModels,
} from '../../planning-model/planning-model-seed';
import { SalesPlanCancellationService } from '../../sales-plan-cancellation.service';
import { SalesPlanDepartmentsService } from '../../sales-plan-departments.service';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanPartDecisionService } from '../../sales-plan-part-decision.service';
import { SalesPlanPartService } from '../../sales-plan-part.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanSubjectsService } from '../../sales-plan-subjects.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';
import { SalesPlanService } from '../../sales-plan.service';

// Real Postgres: company plans (P4.6) and a regression guard that a department plan behaves as before.
let dataSource: DataSource;
let plans: SalesPlanService;
let lifecycle: SalesPlanLifecycleService;
let read: SalesPlanReadService;
let linesService: SalesPlanLinesService;
let writer: SalesPlanLineWriterService;
let write: SalesPlanWriteService;
let parts: SalesPlanPartService;
let decisions: SalesPlanPartDecisionService;
let subjects: SalesPlanSubjectsService;
let cancellations: SalesPlanCancellationService;
let scope: PlanScope;
let sequence = 0;
const enqueued: number[] = [];

const { schema, extra } = testSchemaOptions('company_plan');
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
const director = (): PlanScope => person('all', '1', 'director');
const headTeam = (): PlanScope => person('team', '8', 'head-1', { 'mgr-1': '9' });
const manager = (): PlanScope => person('own', '9', 'mgr-1');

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
        `CREATE TABLE "organization_requisites" ("erpId" varchar PRIMARY KEY, "legalName" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true)`,
    );
    const connection = createTestConnection(dataSource);
    const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
    const scopeService = { resolve: async () => scope } as never;
    const companies = new CompanyDirectoryService(connection);
    const names = {
        subjects: async (c: typeof ctx, refs: Array<{ kind: string; subjectId: string }>) => {
            const found = await companies.names(
                c,
                refs.filter(r => r.kind === 'company').map(r => r.subjectId),
            );
            return new Map([...found].map(([id, name]) => [`company:${id}`, name]));
        },
        departments: async () => new Map(),
        administratorsById: async () => new Map(),
    } as never;
    plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        {} as never,
        companies,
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
    const guard = { assertVisible: async () => undefined } as never;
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
        { acknowledge: async () => undefined } as never,
        { assertUnchanged: async () => undefined } as never,
        new AllocationReserveService(connection),
    );
    decisions = new SalesPlanPartDecisionService(connection, lifecycle);
    writer = new SalesPlanLineWriterService(connection, scopeService, read, guard, parts);
    const departments = new SalesPlanDepartmentsService(connection, scopeService, read, {
        getOwnDepartmentId: async () => 'dept-1',
    } as never);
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
        new CompanyPlanCreateService(connection, plans),
    );
    cancellations = new SalesPlanCancellationService(
        connection,
        scopeService,
        read,
        numbering as never,
        { enqueue: async () => undefined } as never,
    );
    subjects = new SalesPlanSubjectsService(connection, {} as never, scopeService, companies);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

let financialId: number;
beforeEach(async () => {
    enqueued.length = 0;
    scope = director();
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_plan_part, sales_plan_cancellation, sales_slice_set, sales_slice_set_member, sales_slice_set_rule, department, employee_manager, organization_requisites, planning_model_dimension, planning_model, planning_model_kind_dimension, planning_model_kind, planning_dimension_kind RESTART IDENTITY CASCADE',
    );
    await seedPlanningModels((sql, params) => dataSource.query(sql, params));
    financialId = Number(
        (
            await dataSource.query(`SELECT id FROM planning_model WHERE code = $1`, [
                SYSTEM_FINANCIAL_CODE,
            ])
        )[0].id,
    );
    await dataSource.query(
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion") VALUES ('turnover', 'Turnover', true, 1)`,
    );
    await dataSource.query(
        `INSERT INTO organization_requisites ("erpId", "legalName", "isActive") VALUES
         ('org-1', 'Alpha', true), ('org-2', 'Beta', true), ('org-off', 'Gone', false)`,
    );
    await dataSource.query(
        `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES ('dept-1', 'Sales', NULL, true)`,
    );
});

const company = (
    companyErpId: string,
    amount: number,
    metric = 'turnover',
): { companyErpId: string; metric: string; amount: number } => ({
    companyErpId,
    metric,
    amount,
});
const createCompanyPlan = (
    over: Partial<Parameters<SalesPlanWriteService['create']>[1]> = {},
): Promise<number> =>
    write.create(ctx, {
        periodStart: new Date('2026-12-01'),
        periodEnd: new Date('2026-12-31'),
        modelId: String(financialId),
        basis: 'orders',
        kpiCodes: ['turnover'],
        companyLines: [company('org-1', 1000), company('org-2', 500)],
        ...over,
    });
const versionOf = async (planId: number): Promise<number> =>
    Number(
        (
            await dataSource.query(
                'SELECT id FROM sales_plan_version WHERE "planId" = $1 ORDER BY id DESC',
                [planId],
            )
        )[0].id,
    );
const lineIdOf = async (subject: string, versionId?: number): Promise<number> =>
    Number(
        (
            await dataSource.query(
                `SELECT id FROM sales_plan_line WHERE "subjectId" = $1 ${versionId ? `AND "versionId" = ${versionId}` : ''} ORDER BY id DESC`,
                [subject],
            )
        )[0].id,
    );

describe('creating a company plan', () => {
    it('stores company lines under a plan without a department, on the financial model', async () => {
        const planId = await createCompanyPlan();
        const [plan] = await dataSource.query(
            'SELECT "departmentErpId", "modelId", "territoryId" FROM sales_plan WHERE id = $1',
            [planId],
        );
        expect(plan).toEqual({ departmentErpId: null, modelId: financialId, territoryId: null });
        const versionId = await versionOf(planId);
        const lines = await linesService.lines(ctx, versionId, 'turnover', null, {}, true);
        expect(
            lines.map(l => [l.kind, l.subjectId, l.subjectName, l.amount, l.targetAmount]),
        ).toEqual([
            ['company', 'org-1', 'Alpha', 1000, 1000],
            ['company', 'org-2', 'Beta', 500, 500],
        ]);
        const dto = await read.plan(ctx, planId, true);
        expect(dto).toMatchObject({
            departmentErpId: null,
            modelKindCode: 'financial',
            modelGranularity: 'month',
        });
    });

    it('refuses an unknown or inactive company, an unfrozen KPI and a repeated company', async () => {
        await expect(createCompanyPlan({ companyLines: [company('org-x', 1)] })).rejects.toThrow(
            /Unknown or inactive company org-x/,
        );
        await expect(createCompanyPlan({ companyLines: [company('org-off', 1)] })).rejects.toThrow(
            /org-off/,
        );
        await expect(
            createCompanyPlan({ companyLines: [company('org-1', 1, 'margin')] }),
        ).rejects.toThrow();
        await expect(
            createCompanyPlan({ companyLines: [company('org-1', 1), company('org-1', 2)] }),
        ).rejects.toThrow(/repeats a sibling/);
        expect(Number((await dataSource.query('SELECT COUNT(*) AS n FROM sales_plan'))[0].n)).toBe(
            0,
        );
    });

    it('refuses a period that is not one month, a department and a caller below the company-wide scope', async () => {
        await expect(createCompanyPlan({ periodEnd: new Date('2027-01-31') })).rejects.toThrow(
            /exactly one calendar month/,
        );
        await expect(createCompanyPlan({ departmentErpId: 'dept-1' })).rejects.toThrow(
            UserInputError,
        );
        scope = headTeam();
        await expect(createCompanyPlan()).rejects.toThrow(ForbiddenError);
    });

    it('allows one plan per model and month: the second is refused, even when two arrive together', async () => {
        const results = await Promise.allSettled([createCompanyPlan(), createCompanyPlan()]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const failed = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
        expect(failed.reason.message).toMatch(/already has a plan for this month/);
        expect(
            await createCompanyPlan({
                periodStart: new Date('2027-01-01'),
                periodEnd: new Date('2027-01-31'),
            }),
        ).toBeGreaterThan(0);
    });

    it('refuses a duplicate company line in one version at the database too', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await expect(
            dataSource.query(
                `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount) VALUES ($1, 'company', 'org-1', 'turnover', 1, 1)`,
                [versionId],
            ),
        ).rejects.toMatchObject({ code: '23505' });
    });
});

describe('editing a company plan', () => {
    it('saves the lines, edits amounts and refuses department lines and inactive companies', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        const draft = (key: string, kind: LineDraft['kind'], amount: number): LineDraft => ({
            key,
            parentKey: null,
            kind,
            subjectId: key,
            metric: 'turnover',
            targetAmount: amount,
            proposalAmount: null,
            amount,
        });
        await expect(
            write.saveLines(ctx, versionId, [draft('dept-1', 'department', 1)]),
        ).rejects.toThrow(/company lines only/);
        await expect(
            write.saveLines(ctx, versionId, [draft('org-off', 'company', 1)]),
        ).rejects.toThrow(/org-off/);
        await write.saveLines(ctx, versionId, [draft('org-2', 'company', 700)]);
        await writer.updateLines(ctx, versionId, [
            { lineId: String(await lineIdOf('org-2')), amount: 800 },
        ]);
        expect(await dataSource.query(`SELECT "subjectId", amount FROM sales_plan_line`)).toEqual([
            { subjectId: 'org-2', amount: '800' },
        ]);
    });

    it('serializes two writers on the same company line under the plan lock', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        const lineId = String(await lineIdOf('org-1'));
        const results = await Promise.allSettled([
            writer.updateLines(ctx, versionId, [{ lineId, amount: 111 }]),
            writer.updateLines(ctx, versionId, [{ lineId, amount: 222 }]),
            writer.propose(ctx, versionId, [{ lineId, proposalAmount: 333 }]),
        ]);
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        const [line] = await dataSource.query(
            `SELECT amount, "proposalAmount" FROM sales_plan_line WHERE id = $1`,
            [lineId],
        );
        expect([111, 222]).toContain(Number(line.amount));
        expect(Number(line.proposalAmount)).toBe(333);
    });

    it('serializes two whole-plan saves: never a repeated company line', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        const save = (amount: number): Promise<unknown> =>
            write.saveLines(ctx, versionId, [
                {
                    key: 'org-1',
                    kind: 'company',
                    subjectId: 'org-1',
                    metric: 'turnover',
                    targetAmount: amount,
                    amount,
                },
                {
                    key: 'org-2',
                    kind: 'company',
                    subjectId: 'org-2',
                    metric: 'turnover',
                    targetAmount: amount,
                    amount,
                },
            ]);
        const results = await Promise.allSettled([save(1), save(2), save(3)]);
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        const rows = await dataSource.query(
            `SELECT "subjectId", amount FROM sales_plan_line ORDER BY id`,
        );
        expect(rows).toHaveLength(2);
        expect(new Set(rows.map((r: { amount: string }) => r.amount)).size).toBe(1);
    });
});

describe('who sees a company plan', () => {
    it('shows it to the company-wide scope only, in the list, the card and the lines', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        expect((await read.list(ctx, {}, true)).totalItems).toBe(1);
        for (const other of [headTeam(), manager(), person('team', '1', 'director')]) {
            scope = other;
            expect((await read.list(ctx, {}, true)).totalItems).toBe(0);
            expect(await read.plan(ctx, planId, true)).toBeNull();
            expect(await linesService.lines(ctx, versionId, 'turnover', null, {}, true)).toEqual(
                [],
            );
            await expect(
                writer.updateLines(ctx, versionId, [
                    { lineId: String(await lineIdOf('org-1')), amount: 1 },
                ]),
            ).rejects.toThrow();
            await expect(parts.submit(ctx, await lineIdOf('org-1'))).rejects.toThrow();
        }
    });

    it('offers the active companies to the company-wide scope and nobody else', async () => {
        expect(await subjects.options(ctx, 'company', null, null)).toEqual([
            { subjectId: 'org-1', name: 'Alpha' },
            { subjectId: 'org-2', name: 'Beta' },
        ]);
        expect(await subjects.options(ctx, 'company', 'bet', null)).toEqual([
            { subjectId: 'org-2', name: 'Beta' },
        ]);
        scope = headTeam();
        expect(await subjects.options(ctx, 'company', null, null)).toEqual([]);
    });
});

describe('approval of a company plan is closed until the approvals contract has a company scope', () => {
    const noRequest = async (): Promise<void> => {
        expect(enqueued).toEqual([]);
        expect(await dataSource.query('SELECT 1 FROM sales_plan_part')).toHaveLength(0);
    };

    it('refuses to submit a company line or the whole plan and stores nothing', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await expect(parts.submit(ctx, await lineIdOf('org-1'))).rejects.toThrow(
            /COMPANY_PLAN_APPROVAL_NOT_AVAILABLE/,
        );
        await expect(write.submit(ctx, versionId)).rejects.toThrow(
            /COMPANY_PLAN_APPROVAL_NOT_AVAILABLE/,
        );
        await noRequest();
        const listed = await parts.list(ctx, versionId, true);
        expect(listed.map(p => [p.kind, p.canSubmit, p.blockedReason])).toEqual([
            ['company', false, 'COMPANY_PLAN_APPROVAL_NOT_AVAILABLE'],
            ['company', false, 'COMPANY_PLAN_APPROVAL_NOT_AVAILABLE'],
        ]);
    });

    it('still allows the draft to be read and edited, and an approved version to be revised', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await writer.updateLines(ctx, versionId, [
            { lineId: String(await lineIdOf('org-1')), amount: 900 },
        ]);
        await dataSource.query(`UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`, [
            versionId,
        ]);
        await dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [versionId]);
        const revised = await write.revise(ctx, planId, 'The month moved');
        expect(revised.versionNumber).toBe(2);
        expect(
            await dataSource.query(
                `SELECT "subjectId", amount FROM sales_plan_line WHERE "versionId" = $1 ORDER BY "subjectId"`,
                [Number(revised.id)],
            ),
        ).toEqual([
            { subjectId: 'org-1', amount: '900' },
            { subjectId: 'org-2', amount: '500' },
        ]);
        await noRequest();
    });

    it('refuses to cancel an effective company plan and writes no cancellation', async () => {
        const planId = await createCompanyPlan();
        const versionId = await versionOf(planId);
        await dataSource.query(`UPDATE sales_plan_version SET status = 'approved' WHERE id = $1`, [
            versionId,
        ]);
        await dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [versionId]);
        expect(await cancellations.state(ctx, planId, true)).toMatchObject({ canCancel: false });
        await expect(cancellations.request(ctx, planId, 'Wrong month')).rejects.toThrow(
            /revised, not cancelled/,
        );
        expect(await dataSource.query('SELECT 1 FROM sales_plan_cancellation')).toHaveLength(0);
    });
});

describe('a department plan is unchanged', () => {
    const row = (key: string, parentKey: string | null, kind: LineDraft['kind']): LineDraft => ({
        key,
        parentKey,
        kind,
        subjectId: key,
        metric: 'turnover',
        targetAmount: 500,
        proposalAmount: null,
        amount: 500,
    });
    const chain = [
        row('dept-1', null, 'department'),
        row('head-1', 'dept-1', 'head'),
        row('mgr-1', 'head-1', 'manager'),
        row('partner-1', 'mgr-1', 'partner'),
    ];

    it('keeps its model, lines, order, allocation, parts and approval path', async () => {
        const planId = await write.create(ctx, {
            periodStart: new Date('2026-12-01'),
            periodEnd: new Date('2026-12-31'),
            departmentErpId: 'dept-1',
            basis: 'orders',
            kpiCodes: ['turnover'],
        });
        const versionId = await versionOf(planId);
        await write.saveLines(ctx, versionId, chain);
        const [plan] = await dataSource.query(
            `SELECT p."departmentErpId", p."territoryId", m.code FROM sales_plan p JOIN planning_model m ON m.id = p."modelId"`,
        );
        expect(plan).toEqual({
            departmentErpId: 'dept-1',
            territoryId: null,
            code: 'system-territory',
        });
        const stored = await dataSource.query(
            'SELECT id, "parentLineId", kind, "subjectId", amount FROM sales_plan_line ORDER BY id',
        );
        expect(
            stored.map((l: Record<string, string>) => [
                l.id,
                l.parentLineId,
                l.kind,
                l.subjectId,
                l.amount,
            ]),
        ).toEqual([
            [1, null, 'department', 'dept-1', '500'],
            [2, 1, 'head', 'head-1', '500'],
            [3, 2, 'manager', 'mgr-1', '500'],
            [4, 3, 'partner', 'partner-1', '500'],
        ]);
        const top = await linesService.lines(ctx, versionId, 'turnover', null, {}, true);
        expect(top.map(l => [l.subjectId, l.allocated, l.remainder, l.editable])).toEqual([
            ['dept-1', 500, 0, true],
        ]);
        const path: Array<[() => PlanScope, string]> = [
            [manager, 'mgr-1'],
            [headTeam, 'head-1'],
            [director, 'dept-1'],
        ];
        for (const [who, subject] of path) {
            scope = who();
            const partId = await parts.submit(ctx, await lineIdOf(subject));
            await decisions.applyDecision(ctx, {
                partId,
                revision: 1,
                outcome: 'approved',
                comment: null,
                decidedBy: 'approver',
            });
        }
        const rows = await dataSource.query(
            'SELECT kind, status, number FROM sales_plan_part ORDER BY id',
        );
        const planNumber = (await dataSource.query('SELECT number FROM sales_plan'))[0].number;
        expect(rows).toEqual([
            { kind: 'manager', status: 'approved', number: `${planNumber}-01-01` },
            { kind: 'head', status: 'approved', number: `${planNumber}-01-02` },
            { kind: 'department', status: 'approved', number: `${planNumber}-01-03` },
        ]);
        const [after] = await dataSource.query(
            `SELECT v.status, p."effectiveVersionId" FROM sales_plan p JOIN sales_plan_version v ON v."planId" = p.id`,
        );
        expect(after).toEqual({ status: 'approved', effectiveVersionId: versionId });
    });

    it('still allows one plan per department and period and refuses a company line in it', async () => {
        const args = {
            periodStart: new Date('2026-12-01'),
            periodEnd: new Date('2026-12-31'),
            departmentErpId: 'dept-1',
            basis: 'orders' as const,
            kpiCodes: ['turnover'],
        };
        const planId = await write.create(ctx, args);
        await expect(write.create(ctx, args)).rejects.toThrow(/department already has a plan/);
        await expect(
            write.create(ctx, {
                ...args,
                departmentErpId: 'dept-2',
                companyLines: [company('org-1', 1)],
            }),
        ).rejects.toThrow(/belong to a company plan/);
        await expect(
            write.saveLines(ctx, await versionOf(planId), [
                {
                    key: 'org-1',
                    kind: 'company',
                    subjectId: 'org-1',
                    metric: 'turnover',
                    targetAmount: 1,
                    amount: 1,
                },
            ]),
        ).rejects.toThrow(/belong to a company plan/);
    });
});
