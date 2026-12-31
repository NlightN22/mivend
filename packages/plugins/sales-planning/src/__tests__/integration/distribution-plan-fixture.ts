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
import { DistributionDirectoryService } from '../../distribution-directory.service';
import { DistributionPlanCreateService } from '../../distribution-plan-create.service';
import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { SalesPlanAllocation } from '../../entities/sales-plan-allocation.entity';
import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanCompanyAssignment } from '../../entities/sales-plan-company-assignment.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { PlanPartRequestPort } from '../../plan-part-request.port';
import {
    SYSTEM_DISTRIBUTION_CODE,
    SYSTEM_FINANCIAL_CODE,
    seedPlanningModels,
} from '../../planning-model/planning-model-seed';
import { SalesPlanDepartmentsService } from '../../sales-plan-departments.service';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanNamesService } from '../../sales-plan-names.service';
import { SalesPlanPartService } from '../../sales-plan-part.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanWriteService } from '../../sales-plan-write.service';
import { SalesPlanService } from '../../sales-plan.service';
import { SliceSubjectSourcesService } from '../../slice-subject-sources.service';
import { director } from './distribution-plan-scopes';

let dataSource: DataSource;
let scope: PlanScope;
let sequence = 0;
export const enqueued: number[] = [];

const { schema, extra } = testSchemaOptions('distribution_plan');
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
    Department,
    EmployeeManager,
];

export const f = {
    dataSource: undefined as unknown as DataSource,
    plans: undefined as unknown as SalesPlanService,
    lifecycle: undefined as unknown as SalesPlanLifecycleService,
    read: undefined as unknown as SalesPlanReadService,
    linesService: undefined as unknown as SalesPlanLinesService,
    writer: undefined as unknown as SalesPlanLineWriterService,
    write: undefined as unknown as SalesPlanWriteService,
    parts: undefined as unknown as SalesPlanPartService,
    connection: undefined as unknown as ReturnType<typeof createTestConnection>,
    modelId: 0,
    financialId: 0,
    get scope(): PlanScope {
        return scope;
    },
    set scope(value: PlanScope) {
        scope = value;
    },
};

export function useDistributionFixture(): void {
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
            `CREATE TABLE "territory" ("id" SERIAL PRIMARY KEY, "name" varchar NOT NULL, "headAdministratorId" varchar NOT NULL, "status" varchar NOT NULL DEFAULT 'active', "type" varchar NOT NULL DEFAULT 'primary')`,
        );
        await dataSource.query(
            `CREATE TABLE "manufacturer" ("externalId" varchar PRIMARY KEY, "name" varchar, "isActive" boolean NOT NULL DEFAULT true)`,
        );
        await dataSource.query(
            `CREATE TABLE "organization_requisites" ("erpId" varchar PRIMARY KEY, "legalName" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true)`,
        );
        const connection = createTestConnection(dataSource);
        const numbering = { next: async () => `001${String(++sequence).padStart(7, '0')}` };
        const scopeService = { resolve: async () => scope } as never;
        const directory = new DistributionDirectoryService(
            connection,
            new SliceSubjectSourcesService(connection),
        );
        const names = new SalesPlanNamesService(
            connection,
            { names: async () => new Map() } as never,
            new CompanyDirectoryService(connection),
            directory,
        );
        names.administratorsById = async () => new Map();
        const plans = new SalesPlanService(
            connection,
            numbering as never,
            new SalesPlanKpiFreezeService(connection),
            {} as never,
            new CompanyDirectoryService(connection),
        );
        const lifecycle = new SalesPlanLifecycleService(connection);
        const read = new SalesPlanReadService(connection, scopeService, names);
        const linesService = new SalesPlanLinesService(
            connection,
            scopeService,
            names,
            read,
            new AllocationReserveService(connection),
        );
        const port = new PlanPartRequestPort();
        port.register(async (_ctx, partId) => {
            enqueued.push(partId);
        });
        const parts = new SalesPlanPartService(
            connection,
            scopeService,
            linesService,
            names,
            port,
            { acknowledge: async () => undefined } as never,
            { assertUnchanged: async () => undefined } as never,
            new AllocationReserveService(connection),
        );
        const guard = { assertVisible: async () => undefined } as never;
        const own = { getOwnDepartmentId: async () => 'dept-1' } as never;
        Object.assign(f, {
            dataSource,
            connection,
            plans,
            lifecycle,
            read,
            linesService,
            parts,
            writer: new SalesPlanLineWriterService(connection, scopeService, read, guard, parts),
            write: new SalesPlanWriteService(
                connection,
                plans,
                lifecycle,
                scopeService,
                read,
                own,
                guard,
                parts,
                {} as never,
                names,
                new SalesPlanDepartmentsService(
                    connection,
                    scopeService,
                    read,
                    own,
                    new ReportingHierarchyService(connection),
                ),
                new CompanyPlanCreateService(connection, plans),
                new DistributionPlanCreateService(connection, plans, directory),
            ),
        });
    });

    afterAll(async () => {
        await dataSource.destroy();
        await dropTestSchema(schema);
    });

    beforeEach(async () => {
        enqueued.length = 0;
        scope = director();
        await dataSource.query(
            'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_plan_part, sales_plan_cancellation, sales_slice_set, sales_slice_set_member, sales_slice_set_rule, department, employee_manager, territory, manufacturer, organization_requisites, planning_model_dimension, planning_model, planning_model_kind_dimension, planning_model_kind, planning_dimension_kind RESTART IDENTITY CASCADE',
        );
        await seedPlanningModels((sql, params) => dataSource.query(sql, params));
        f.modelId = Number(
            (
                await dataSource.query(`SELECT id FROM planning_model WHERE code = $1`, [
                    SYSTEM_DISTRIBUTION_CODE,
                ])
            )[0].id,
        );
        f.financialId = Number(
            (
                await dataSource.query(`SELECT id FROM planning_model WHERE code = $1`, [
                    SYSTEM_FINANCIAL_CODE,
                ])
            )[0].id,
        );
        await dataSource.query(
            `INSERT INTO organization_requisites ("erpId", "legalName", "isActive") VALUES ('org-1', 'Alpha Co', true)`,
        );
        await dataSource.query(
            `INSERT INTO sales_plan_metric (code, name, additive, unit, "countParams", "definitionVersion") VALUES
             ('partners', 'Partners', false, 'count', '{"countingUnit":"partner","window":"calendarMonth","thresholdAmount":null}', 1),
             ('points', 'Points', false, 'count', '{"countingUnit":"delivery-point","window":"calendarMonth","thresholdAmount":null}', 1),
             ('turnover', 'Turnover', true, 'money', NULL, 1)`,
        );
        await dataSource.query(
            `INSERT INTO territory (name, "headAdministratorId", status, type) VALUES
             ('North', '8', 'active', 'primary'), ('South', '9', 'active', 'primary'),
             ('Closed', '8', 'inactive', 'primary'), ('Extra', '8', 'active', 'additional')`,
        );
        await dataSource.query(
            `INSERT INTO manufacturer ("externalId", name, "isActive") VALUES
             ('brand-a', 'Alpha', true), ('brand-b', 'Beta', true), ('brand-off', 'Gone', false)`,
        );
    });
}
