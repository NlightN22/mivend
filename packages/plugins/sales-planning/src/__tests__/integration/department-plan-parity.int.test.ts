import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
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

import { AllocationReserveService } from '../../allocation-reserve.service';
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
import { seedPlanningModels } from '../../planning-model/planning-model-seed';
import { SalesPlanDepartmentsService } from '../../sales-plan-departments.service';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanPartDecisionService } from '../../sales-plan-part-decision.service';
import { SalesPlanPartService } from '../../sales-plan-part.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';
import { SalesPlanService } from '../../sales-plan.service';

// Parity guard: the observed values were recorded by running this file on the code before P4.6 (PARITY_RECORD=1) and are compared as is.
const GOLDEN = join(__dirname, 'department-plan-parity.golden.json');
const { schema, extra } = testSchemaOptions('department_plan_parity');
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

let dataSource: DataSource;
let scope: PlanScope;
let write: SalesPlanWriteService;
let read: SalesPlanReadService;
let linesService: SalesPlanLinesService;
let parts: SalesPlanPartService;
let decisions: SalesPlanPartDecisionService;
let sequence = 0;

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
        departments: async () => new Map([['dept-1', 'Sales']]),
        administratorsById: async () => new Map(),
    } as never;
    const lifecycle = new SalesPlanLifecycleService(connection);
    // Arguments after the territory stub exist only after P4.6; the code before it ignores them.
    const plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        {} as never,
        {} as never,
    );
    read = new SalesPlanReadService(connection, scopeService, names);
    linesService = new SalesPlanLinesService(
        connection,
        scopeService,
        names,
        read,
        new AllocationReserveService(connection),
    );
    const port = new PlanPartRequestPort();
    port.register(async () => undefined);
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
    const departments = new SalesPlanDepartmentsService(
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
        { assertVisible: async () => undefined } as never,
        parts,
        {} as never,
        names,
        departments,
        { createIfCompany: async () => null } as never,
    );
    await seedPlanningModels((sql, params) => dataSource.query(sql, params));
    await dataSource.query(
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion", "factSource") VALUES ('turnover', 'Turnover', true, 1, 'turnover')`,
    );
    await dataSource.query(
        `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES ('dept-1', 'Sales', NULL, true)`,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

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
const lineId = async (subject: string): Promise<number> =>
    Number(
        (
            await dataSource.query('SELECT id FROM sales_plan_line WHERE "subjectId" = $1', [
                subject,
            ])
        )[0].id,
    );

describe('a department plan', () => {
    it('gives the values recorded before the company plan was added', async () => {
        scope = person('all', '1', 'director');
        const planId = await write.create(ctx, {
            periodStart: new Date('2026-12-01'),
            periodEnd: new Date('2026-12-31'),
            departmentErpId: 'dept-1',
            basis: 'orders',
            kpiCodes: ['turnover'],
        });
        const [{ id: versionId }] = await dataSource.query('SELECT id FROM sales_plan_version');
        await write.saveLines(ctx, versionId, chain);
        const observed: Record<string, unknown> = {};
        const planNumber = (await dataSource.query('SELECT number FROM sales_plan'))[0].number;
        observed.plan = (
            await dataSource.query(
                `SELECT p.id, p."departmentErpId", p."territoryId", p."parentPlanId", m.code AS model FROM sales_plan p JOIN planning_model m ON m.id = p."modelId"`,
            )
        )[0];
        observed.lines = (
            await dataSource.query(
                'SELECT id, "parentLineId", kind, "subjectId", metric, "targetAmount", "proposalAmount", amount FROM sales_plan_line ORDER BY id',
            )
        ).map(Object.values);
        const levels: unknown[] = [];
        let parent: number | null = null;
        for (const subject of ['dept-1', 'head-1', 'mgr-1', 'partner-1']) {
            const found = await linesService.lines(ctx, versionId, 'turnover', parent, {}, true);
            levels.push(
                found.map(l => [
                    l.kind,
                    l.subjectId,
                    l.amount,
                    l.allocated,
                    l.reserve,
                    l.remainder,
                    l.editable,
                    l.canAllocate,
                    l.canAddChildren,
                ]),
            );
            parent = await lineId(subject);
        }
        observed.levels = levels;
        const dto = await read.plan(ctx, planId, true);
        observed.card = {
            departmentErpId: dto?.departmentErpId,
            departmentName: dto?.departmentName,
            modelName: dto?.modelName,
            compositionPolicy: dto?.compositionPolicy,
            canEdit: dto?.canEdit,
            canEditLines: dto?.canEditLines,
            canRevise: dto?.canRevise,
            status: dto?.latestVersion.status,
        };
        const path: Array<[PlanScope, string]> = [
            [person('own', '9', 'mgr-1'), 'mgr-1'],
            [person('team', '8', 'head-1', { 'mgr-1': '9' }), 'head-1'],
            [person('all', '1', 'director'), 'dept-1'],
        ];
        const decided: unknown[] = [];
        for (const [who, subject] of path) {
            scope = who;
            const partId = await parts.submit(ctx, await lineId(subject));
            decided.push(
                await decisions.applyDecision(ctx, {
                    partId,
                    revision: 1,
                    outcome: 'approved',
                    comment: null,
                    decidedBy: 'approver',
                }),
            );
        }
        observed.decisions = decided;
        observed.parts = (
            await dataSource.query(
                'SELECT id, "anchorLineId", ordinal, number, kind, revision, status FROM sales_plan_part ORDER BY id',
            )
        ).map((p: Record<string, unknown>) => ({
            ...p,
            number: String(p.number).replace(planNumber, 'N'),
        }));
        observed.version = (
            await dataSource.query(
                `SELECT v.status, v."versionNumber", p."effectiveVersionId" FROM sales_plan p JOIN sales_plan_version v ON v."planId" = p.id`,
            )
        )[0];
        let duplicate = '';
        try {
            await write.create(ctx, {
                periodStart: new Date('2026-12-01'),
                periodEnd: new Date('2026-12-31'),
                departmentErpId: 'dept-1',
                basis: 'orders',
                kpiCodes: ['turnover'],
            });
        } catch (error) {
            duplicate = (error as Error).message;
        }
        observed.duplicate = duplicate;
        const actual = JSON.parse(JSON.stringify(observed));
        if (process.env.PARITY_RECORD) {
            writeFileSync(GOLDEN, `${JSON.stringify(actual, null, 2)}\n`);
            return;
        }
        expect(existsSync(GOLDEN)).toBe(true);
        expect(actual).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')));
    });
});
