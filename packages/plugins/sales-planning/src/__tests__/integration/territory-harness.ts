import { AllocationReserveService } from '../../allocation-reserve.service';
import { PLANNING_MODEL_ENTITIES } from '../../entities/planning-model-entities';
import { DataSource } from 'typeorm';
import { Administrator, AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import type { TerritoryCompositionDto } from '@mivend/plugin-territories';
import { Department } from '@mivend/plugin-access-control';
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
import { SalesPlanCompanyAssignment } from '../../entities/sales-plan-company-assignment.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesSliceSet } from '../../entities/sales-slice-set.entity';
import { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { SalesSliceSetRule } from '../../entities/sales-slice-set-rule.entity';
import { PlanPartRequestPort } from '../../plan-part-request.port';
import type { SalesPlanPartDto } from '../../sales-plan-api.types';
import { SalesPlanKpiFreezeService } from '../../sales-plan-kpi-freeze.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import { SalesPlanPartDecisionService } from '../../sales-plan-part-decision.service';
import { SalesPlanPartService } from '../../sales-plan-part.service';
import { SalesPlanReadService } from '../../sales-plan-read.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlanTerritoryService } from '../../sales-plan-territory.service';
import { SalesPlanService } from '../../sales-plan.service';
import { giveTotals } from './composition-totals';
import { SalesPlanningResolver } from '../../sales-planning.resolver';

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
];
const ERP_IDS: Record<string, string> = { '2': 'head-2', '3': 'mgr-3' };

const person = (administratorId: string, callerErpId: string): PlanScope => ({
    kind: 'own',
    administratorId,
    callerErpId,
    readErpIds: new Set([callerErpId]),
    teamErpIds: new Set<string>(),
    teamAdministratorIds: [],
});
const SCOPES: Record<string, PlanScope> = {
    head: {
        ...person('2', 'head-2'),
        kind: 'team',
        teamErpIds: new Set(['head-2']),
        teamAdministratorIds: ['2'],
    },
    manager: person('3', 'mgr-3'),
    director: { ...person('1', 'director'), kind: 'all' },
};

// A territory plan owned by its head, with the services a request goes through.
export async function territoryHarness(name: string) {
    const { schema, extra } = testSchemaOptions(name);
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    const ctx: RequestContext = testRequestContext;
    let scope = SCOPES.head;
    let composition: TerritoryCompositionDto;
    let sequence = 0;
    const scopes = { resolve: async () => scope } as never;
    const names = {
        subjects: async () => new Map(),
        departments: async () => new Map(),
        administratorsById: async () => new Map(),
    } as never;
    const administrators = {
        findOneBy: async ({ id }: { id: string }) => ({ customFields: { erpId: ERP_IDS[id] } }),
    };
    const composing = {
        getRepository: (c: RequestContext, entity: unknown) =>
            entity === Administrator
                ? administrators
                : connection.getRepository(c, entity as typeof SalesPlanLine),
    };
    const territories = new SalesPlanTerritoryService(
        composing as never,
        { on: async () => composition } as never,
        { capture: async () => undefined, matches: async () => true } as never,
    );
    const plans = new SalesPlanService(
        connection,
        { next: async () => `001${String(++sequence).padStart(7, '0')}` } as never,
        new SalesPlanKpiFreezeService(connection),
        territories,
        {} as never,
    );
    const read = new SalesPlanReadService(connection, scopes, names);
    const lines = new SalesPlanLinesService(
        connection,
        scopes,
        names,
        read,
        new AllocationReserveService(connection),
    );
    const port = new PlanPartRequestPort();
    port.register(async () => undefined);
    const parts = new SalesPlanPartService(
        connection,
        scopes,
        lines,
        names,
        port,
        { acknowledge: async () => undefined } as never,
        territories,
        new AllocationReserveService(connection),
    );
    const decisions = new SalesPlanPartDecisionService(
        connection,
        new SalesPlanLifecycleService(connection),
    );
    const guard = { assertVisible: async () => undefined } as never;
    const writer = new SalesPlanLineWriterService(connection, scopes, read, guard, parts);
    const none = {} as never;
    const resolver = new SalesPlanningResolver(read, lines, none, none, writer, none, none, parts);

    // A subject that holds two lines is named `<subject>:<kind>`.
    const lineId = async (ref: string): Promise<number> => {
        const [subject, kind] = ref.split(':');
        const rows = await dataSource.query(
            `SELECT id FROM sales_plan_line WHERE "subjectId" = $1 AND ($2::text IS NULL OR kind::text = $2)`,
            [subject, kind ?? null],
        );
        return rows[0].id;
    };
    const as = (who: string): void => {
        scope = SCOPES[who];
    };
    return {
        ctx,
        resolver,
        lineId,
        as,
        close: async (): Promise<void> => {
            await dataSource.destroy();
            await dropTestSchema(schema);
        },
        reset: async (): Promise<void> => {
            await dataSource.query(
                'TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_metric, sales_plan_part, department RESTART IDENTITY',
            );
            await dataSource.query(
                `INSERT INTO sales_plan_metric (code, name, additive, "definitionVersion", "factSource") VALUES ('turnover', 'Turnover', true, 1, 'turnover')`,
            );
            await dataSource.query(
                `INSERT INTO department ("erpId", name, "parentErpId", "isActive") VALUES ('dept-1', 'Sales', NULL, true)`,
            );
            scope = SCOPES.head;
        },
        create: async (over: Partial<TerritoryCompositionDto> = {}) => {
            composition = {
                territoryId: '1',
                name: 'Territory 1',
                channelName: 'b2b',
                departmentErpId: 'dept-1',
                headAdministratorId: '2',
                assigneeAdministratorId: '3',
                memberPartnerUuids: ['c1', 'c2'],
                ...over,
            };
            const { version } = await plans.createPlan(ctx, {
                periodStart: '2027-01-01',
                periodEnd: '2027-01-31',
                departmentErpId: 'dept-1',
                territoryId: 1,
                ownerAdministratorId: '2',
                basis: 'orders',
                kpiCodes: ['turnover'],
                createdByAdministratorId: '2',
            });
            return { versionId: version.id as number };
        },
        submit: async (who: string, ref: string): Promise<number> => {
            as(who);
            const id = await lineId(ref);
            const [{ versionId }] = await dataSource.query(
                'SELECT "versionId" FROM sales_plan_line WHERE id = $1',
                [id],
            );
            await giveTotals(dataSource, versionId);
            return parts.submit(ctx, id);
        },
        approve: async (ref: string): Promise<void> => {
            const [part] = await dataSource.query(
                'SELECT id, revision FROM sales_plan_part WHERE "anchorLineId" = $1',
                [await lineId(ref)],
            );
            await decisions.applyDecision(ctx, {
                partId: part.id,
                revision: part.revision,
                outcome: 'approved',
                comment: null,
                decidedBy: 'approver',
            });
        },
        partOf: async (
            who: string,
            versionId: number,
            ref: string,
        ): Promise<SalesPlanPartDto | undefined> => {
            as(who);
            const id = String(await lineId(ref));
            return (await parts.list(ctx, versionId, true)).find(p => p.anchorLineId === id);
        },
        amountOf: async (subject: string): Promise<number> => {
            const [row] = await dataSource.query(
                'SELECT amount FROM sales_plan_line WHERE "subjectId" = $1',
                [subject],
            );
            return Number(row.amount);
        },
        statusOf: async (versionId: number): Promise<string> => {
            const [row] = await dataSource.query(
                'SELECT status FROM sales_plan_version WHERE id = $1',
                [versionId],
            );
            return row.status;
        },
    };
}

export type TerritoryHarness = Awaited<ReturnType<typeof territoryHarness>>;
