import { AllocationReserveService } from '../../allocation-reserve.service';
import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { SYSTEM_MODEL_CODE, seedPlanningModels } from '../../planning-model/planning-model-seed';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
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

import { SalesPartnerCycleProfile } from '../../entities/sales-partner-cycle-profile.entity';
import { SalesPartnerCycleWindow } from '../../entities/sales-partner-cycle-window.entity';
import { SalesPartnerCycleWindowMonth } from '../../entities/sales-partner-cycle-window-month.entity';
import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanCompanyAssignment } from '../../entities/sales-plan-company-assignment.entity';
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
import { SalesPlanPartService } from '../../sales-plan-part.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanService } from '../../sales-plan.service';

import type { AllocationRequest } from '../../allocation-types';
import { SalesPlanAllocationService } from '../../sales-plan-allocation.service';

export let dataSource: DataSource;
export let plans: SalesPlanService;
export let lifecycle: SalesPlanLifecycleService;
export let linesService: SalesPlanLinesService;
export let writer: SalesPlanLineWriterService;
export let parts: SalesPlanPartService;
export let allocation: SalesPlanAllocationService;
let sequence = 0;
export const state = {
    scope: undefined as unknown as PlanScope,
    historyFigures: new Map<number, number>() as Map<number, number> | Error,
    historyCalls: [] as Array<{ from: string; to: string; basis: string }>,
    enqueued: [] as number[],
};

const { schema, extra } = testSchemaOptions('sales_plan_alloc');
export const ctx = testRequestContext;
const ENTITIES = [
    SalesPlanCancellation,
    SalesPlanRangeDismissal,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanCompanyAssignment,
    SalesPlanMetric,
    SalesPlanPart,
    SalesSliceSet,
    SalesSliceSetMember,
    SalesSliceSetRule,
    SalesPartnerCycleWindow,
    SalesPartnerCycleWindowMonth,
    SalesPartnerCycleProfile,
    Department,
    EmployeeManager,
];

export const OWNER = '7';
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
export const scopes = {
    owner: (): PlanScope =>
        person('team', OWNER, 'boss', { 'head-1': '8', 'mgr-1': '9', 'mgr-2': '13' }),
    manager: (): PlanScope => person('own', '9', 'mgr-1'),
    stranger: (): PlanScope => person('own', '99', 'mgr-99'),
};

export async function startHarness(): Promise<void> {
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
    await seedPlanningModels((sql, params) => dataSource.query(sql, params as never));
    const connection = createTestConnection(dataSource);
    const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
    const scopeService = { resolve: async () => state.scope } as never;
    const names = {
        subjects: async () => new Map(),
        departments: async () => new Map(),
        administratorsById: async () => new Map(),
    } as never;
    plans = new SalesPlanService(
        connection,
        numbering as never,
        new SalesPlanKpiFreezeService(connection),
        {} as never,
        {} as never,
    );
    lifecycle = new SalesPlanLifecycleService(connection);
    const read = new SalesPlanReadService(connection, scopeService, names);
    const reserves = new AllocationReserveService(connection);
    linesService = new SalesPlanLinesService(connection, scopeService, names, read, reserves);
    const guard = { assertVisible: async () => undefined } as never;
    const port = new PlanPartRequestPort();
    port.register(async (_ctx, partId) => {
        state.enqueued.push(partId);
    });
    parts = new SalesPlanPartService(
        connection,
        scopeService,
        linesService,
        names,
        port,
        { acknowledge: async () => undefined } as never,
        { assertUnchanged: async () => undefined } as never,
        reserves,
    );
    writer = new SalesPlanLineWriterService(connection, scopeService, read, guard, parts);
    const history = {
        figures: async (_ctx: unknown, input: { from: string; to: string; basis: string }) => {
            state.historyCalls.push({ from: input.from, to: input.to, basis: input.basis });
            if (state.historyFigures instanceof Error) throw state.historyFigures;
            return state.historyFigures;
        },
    } as never;
    allocation = new SalesPlanAllocationService(
        connection,
        linesService,
        names,
        history,
        reserves,
        writer,
    );
}

export async function stopHarness(): Promise<void> {
    await dataSource.destroy();
    await dropTestSchema(schema);
}

export async function resetHarness(): Promise<void> {
    state.enqueued.length = 0;
    state.historyCalls = [];
    state.historyFigures = new Map();
    state.scope = scopes.owner();
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_plan_part, sales_slice_set, sales_slice_set_member, sales_slice_set_rule, sales_partner_cycle_window, sales_partner_cycle_window_month, sales_partner_cycle_profile, department, employee_manager RESTART IDENTITY',
    );
    await dataSource.query(`UPDATE planning_model SET "reserveAllowed" = ("code" = $1)`, [
        SYSTEM_MODEL_CODE,
    ]);
    await dataSource.query(
        `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion", "factSource") VALUES ('turnover', 'Turnover', true, 1, 'turnover')`,
    );
    await dataSource.query(
        `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES ('dept-1', 'Sales', NULL, true)`,
    );
    await dataSource.query(
        `INSERT INTO employee_manager ("erpId", "managerErpIds", "departmentErpId") VALUES ('head-1', '{boss}', 'dept-1')`,
    );
}

export const row = (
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

// dept-1 > head-1 (600) > mgr-1 (300) > partner-1, partner-8; head-1 > mgr-2 (300) > partner-2
export const tree = [
    row('dept-1', null, 'department', 1000),
    row('head-1', 'dept-1', 'head', 600),
    row('mgr-1', 'head-1', 'manager', 300),
    row('partner-1', 'mgr-1', 'partner', 200),
    row('partner-8', 'mgr-1', 'partner', 100),
    row('mgr-2', 'head-1', 'manager', 300),
    row('partner-2', 'mgr-2', 'partner', 300),
];

export async function draft(): Promise<number> {
    const { version } = await plans.createPlan(ctx, {
        periodStart: '2027-03-01',
        periodEnd: '2027-03-31',
        departmentErpId: 'dept-1',
        kpiCodes: ['turnover'],
        ownerAdministratorId: OWNER,
        basis: 'orders',
        createdByAdministratorId: OWNER,
    });
    await plans.saveLines(ctx, version.id as number, tree);
    return version.id as number;
}

export const idOf = async (subject: string): Promise<number> =>
    Number(
        (
            await dataSource.query('SELECT id FROM sales_plan_line WHERE "subjectId" = $1', [
                subject,
            ])
        )[0].id,
    );
export const amountOf = async (subject: string): Promise<number> =>
    Number(
        (
            await dataSource.query('SELECT amount FROM sales_plan_line WHERE "subjectId" = $1', [
                subject,
            ])
        )[0].amount,
    );
export const stored = async (): Promise<Array<{ method: string; reserveAmount: string }>> =>
    dataSource.query('SELECT method, "reserveAmount" FROM sales_plan_allocation');

export const request = async (
    versionId: number,
    parent: string,
    over: Partial<AllocationRequest> = {},
): Promise<AllocationRequest> => ({
    versionId,
    parentLineId: await idOf(parent),
    method: 'even',
    reserveAmount: 0,
    figures: [],
    historyBasis: null,
    historyFrom: null,
    historyTo: null,
    ...over,
});

export const codeOf = async (work: Promise<unknown>): Promise<string | undefined> => {
    try {
        await work;
    } catch (error) {
        return (error as { extensions?: { code?: string } }).extensions?.code ?? 'OTHER';
    }
    return undefined;
};
