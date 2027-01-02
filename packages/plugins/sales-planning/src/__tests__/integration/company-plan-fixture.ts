import { afterAll, beforeAll, beforeEach } from 'vitest';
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
import { SalesChannel, Territory } from '@mivend/plugin-territories';
import { SalesPlanCompanyAssignment } from '../../entities/sales-plan-company-assignment.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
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
import { director } from './company-plan-scopes';
import { SalesPlanSubjectsService } from '../../sales-plan-subjects.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';
import { SalesPlanService } from '../../sales-plan.service';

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
export const enqueued: number[] = [];

const { schema, extra } = testSchemaOptions('company_plan');
export const ctx = testRequestContext;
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
    SalesPlanCompanyAssignment,
    Territory,
    SalesChannel,
];

let financialId: number;

export const f = {
    get dataSource() {
        return dataSource;
    },
    get plans() {
        return plans;
    },
    get lifecycle() {
        return lifecycle;
    },
    get read() {
        return read;
    },
    get linesService() {
        return linesService;
    },
    get writer() {
        return writer;
    },
    get write() {
        return write;
    },
    get parts() {
        return parts;
    },
    get decisions() {
        return decisions;
    },
    get subjects() {
        return subjects;
    },
    get cancellations() {
        return cancellations;
    },
    get scope() {
        return scope;
    },
    set scope(value: PlanScope) {
        scope = value;
    },
    get financialId() {
        return financialId;
    },
};

export function useCompanyFixture(): void {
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
            `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion", "factSource") VALUES ('turnover', 'Turnover', true, 1, 'turnover')`,
        );
        await dataSource.query(
            `INSERT INTO organization_requisites ("erpId", "legalName", "isActive") VALUES
         ('org-1', 'Alpha', true), ('org-2', 'Beta', true), ('org-off', 'Gone', false)`,
        );
        await dataSource.query(
            `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES ('dept-1', 'Sales', NULL, true)`,
        );
    });
}

export const company = (
    companyErpId: string,
    amount: number,
    metric = 'turnover',
): { companyErpId: string; metric: string; amount: number } => ({
    companyErpId,
    metric,
    amount,
});
export const createCompanyPlan = (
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
export const versionOf = async (planId: number): Promise<number> =>
    Number(
        (
            await dataSource.query(
                'SELECT id FROM sales_plan_version WHERE "planId" = $1 ORDER BY id DESC',
                [planId],
            )
        )[0].id,
    );
export const lineIdOf = async (subject: string, versionId?: number): Promise<number> =>
    Number(
        (
            await dataSource.query(
                `SELECT id FROM sales_plan_line WHERE "subjectId" = $1 ${versionId ? `AND "versionId" = ${versionId}` : ''} ORDER BY id DESC`,
                [subject],
            )
        )[0].id,
    );
