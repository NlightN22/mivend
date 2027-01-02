import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    PlanCancellationRequestPort,
    PLANNING_MODEL_ENTITIES,
    SalesPlan,
    SalesPlanCancellation,
    SalesPlanCancellationDecisionService,
    SalesPlanCancellationService,
    SalesPlanLifecycleService,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesPlanPart,
    SalesPlanService,
    SalesPlanVersion,
    SalesPlanRangeDismissal,
} from '@mivend/plugin-sales-planning';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalPlanCancelRequest } from '../../entities/external-plan-cancel-request.entity';
import { PlanCancelFactsService } from '../../plan-cancel/plan-cancel-facts.service';
import { PlanCancelRequestService } from '../../plan-cancel/plan-cancel-request.service';
import { PlanCancelResultHandler } from '../../plan-cancel/plan-cancel-result.handler';
import { PlanCancelSenderService } from '../../plan-cancel/plan-cancel-sender.service';
import { approvalEvent } from '../fixtures/approval-event';

const ctx = testRequestContext;
const ENTITIES = [
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanRangeDismissal,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesPlanPart,
    SalesPlanCancellation,
    ExternalPlanCancelRequest,
    ExternalApprovalResult,
];

export interface PlanCancelHarness {
    dataSource: DataSource;
    service: SalesPlanCancellationService;
    lifecycle: SalesPlanLifecycleService;
    plans: SalesPlanService;
    results: PlanCancelResultHandler;
    sender: PlanCancelSenderService;
    createApproval: ReturnType<typeof vi.fn>;
    scope: { kind: 'own' | 'all'; administratorId: string; callerErpId: string | null };
    seedPlan(periodEnd?: string): Promise<{ planId: number; versionId: number; uuid: string }>;
    one<T>(sql: string, params?: unknown[]): Promise<T>;
    message(over?: Parameters<typeof approvalEvent>[0]): Promise<string>;
}

export function usePlanCancelHarness(name: string): PlanCancelHarness {
    const { schema, extra } = testSchemaOptions(name);
    const h = { createApproval: vi.fn() } as unknown as PlanCancelHarness;
    let sequence = 0;

    beforeAll(async () => {
        setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
        await createTestSchema(schema);
        h.dataSource = new DataSource({
            type: 'postgres',
            ...testDataSourceConnectionOptions(),
            schema,
            extra,
            entities: ENTITIES,
            synchronize: true,
        });
        await h.dataSource.initialize();
        for (const table of [
            `department (id serial PRIMARY KEY, "erpId" varchar, name varchar)`,
            `administrator (id serial PRIMARY KEY, "customFieldsErpid" varchar)`,
            `channel (id serial PRIMARY KEY, "defaultCurrencyCode" varchar)`,
            `organization_requisites ("erpId" varchar PRIMARY KEY, "legalName" varchar)`,
            `sales_plan_version_range (id serial PRIMARY KEY, "versionId" int, "productTerritoryId" int)`,
        ]) {
            await h.dataSource.query(`CREATE TABLE ${table}`);
        }
        const connection = createTestConnection(h.dataSource);
        const port = new PlanCancellationRequestPort();
        new PlanCancelRequestService(connection, new PlanCancelFactsService(connection), port, {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        }).onApplicationBootstrap();
        const decisions = new SalesPlanCancellationDecisionService(connection);
        const scopes = {
            resolve: async () => ({
                ...h.scope,
                readErpIds: new Set<string>(),
                teamErpIds: new Set<string>(),
                teamAdministratorIds: [] as string[],
            }),
        } as never;
        // Only revise of a plan without a territory is used, which needs no other collaborator.
        h.plans = new SalesPlanService(
            connection,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );
        h.service = new SalesPlanCancellationService(
            connection,
            scopes,
            { isVisible: async () => true } as never,
            { next: async () => String(++sequence).padStart(10, '0') } as never,
            port,
        );
        h.lifecycle = new SalesPlanLifecycleService(connection);
        h.results = new PlanCancelResultHandler(connection, decisions);
        h.sender = new PlanCancelSenderService(
            connection,
            { createApproval: h.createApproval } as unknown as ApprovalsClient,
            decisions,
            { create: async () => ctx } as never,
        );
    });

    afterAll(async () => {
        await h.dataSource.destroy();
        await dropTestSchema(schema);
    });

    beforeEach(async () => {
        h.createApproval.mockReset();
        h.scope = { kind: 'all', administratorId: '1', callerErpId: 'head-1' };
        await h.dataSource.query(
            `TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_part, sales_plan_cancellation,
             external_plan_cancel_request, external_approval_result, department, administrator, channel,
             sales_plan_version_range RESTART IDENTITY`,
        );
        await h.dataSource.query(`INSERT INTO channel ("defaultCurrencyCode") VALUES ('RUB')`);
        await h.dataSource.query(`INSERT INTO department ("erpId", name) VALUES ('dept-1', 'D 1')`);
        await h.dataSource.query(
            `INSERT INTO administrator ("customFieldsErpid") VALUES ('head-1')`,
        );
    });

    h.one = async <T>(sql: string, params: unknown[] = []) =>
        (await h.dataSource.query(sql, params))[0] as T;

    h.seedPlan = async (periodEnd = '2099-12-31') => {
        const { id: planId } = await h.one<{ id: number }>(
            `INSERT INTO sales_plan (uuid, number, "periodStart", "periodEnd", "departmentErpId", "ownerAdministratorId")
             VALUES ($1, '0010000001', '2026-01-01', $2, 'dept-1', '1') RETURNING id`,
            [randomUUID(), periodEnd],
        );
        const uuid = randomUUID();
        const { id: versionId } = await h.one<{ id: number }>(
            `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId", snapshot)
             VALUES ($1, $2, 1, 'approved', 'orders', '1',
                     '{"kpis":{"turnover":{"unit":"money","factSource":"turnover"}}}'::jsonb) RETURNING id`,
            [uuid, planId],
        );
        await h.dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = $1`, [versionId]);
        const { id: top } = await h.one<{ id: number }>(
            `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount)
             VALUES ($1, 'department', 'dept-1', 'turnover', 100000, 100000) RETURNING id`,
            [versionId],
        );
        await h.dataSource.query(
            `INSERT INTO sales_plan_line ("versionId", "parentLineId", kind, "subjectId", metric, "targetAmount", amount)
             VALUES ($1, $2, 'partner', '00000000-0000-4000-8000-000000000001', 'turnover', 100000, 100000)`,
            [versionId, top],
        );
        return { planId, versionId, uuid };
    };

    // The result of the newest request.
    h.message = async (over = {}) => {
        const row = await h.one<{ documentUuid: string; documentVersion: number; key: string }>(
            `SELECT "documentUuid", "documentVersion", "idempotencyKey" AS key
               FROM external_plan_cancel_request ORDER BY id DESC LIMIT 1`,
        );
        return JSON.stringify(
            approvalEvent({
                entityId: row.documentUuid,
                entityVersion: row.documentVersion,
                causationId: row.key,
                ...over,
            }),
        );
    };

    return h;
}
