import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    SalesPlan,
    SalesPlanLifecycleService,
    SalesPlanLine,
    SalesPlanMetric,
    SalesPlanVersion,
} from '@mivend/plugin-sales-planning';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalPlanApprovalRequest } from '../../entities/external-plan-approval-request.entity';
import { PlanApprovalRequestService } from '../../plan/plan-approval-request.service';
import { PlanFactsService } from '../../plan/plan-facts.service';
import { PlanResultHandler } from '../../plan/plan-result.handler';
import { approvalEvent } from '../fixtures/approval-event';

// Real Postgres: the unique version row and the plan lock decide who wins when requests or results race.
let dataSource: DataSource;
let requests: PlanApprovalRequestService;
let results: PlanResultHandler;

const { schema, extra } = testSchemaOptions('external_plan_approvals');
const ctx = testRequestContext;
const ENTITIES = [
    SalesPlan,
    SalesPlanVersion,
    SalesPlanLine,
    SalesPlanMetric,
    ExternalPlanApprovalRequest,
    ExternalApprovalResult,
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
    await dataSource.query(
        `CREATE TABLE department (id serial PRIMARY KEY, "erpId" varchar, name varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE administrator (id serial PRIMARY KEY, "customFieldsErpid" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE channel (id serial PRIMARY KEY, "defaultCurrencyCode" varchar)`,
    );
    const connection = createTestConnection(dataSource);
    const lifecycle = new SalesPlanLifecycleService(connection);
    requests = new PlanApprovalRequestService(
        connection,
        new PlanFactsService(connection),
        lifecycle,
        { instanceType: 'central', sourceId: 'mivend' },
    );
    results = new PlanResultHandler(connection, lifecycle);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE sales_plan, sales_plan_version, sales_plan_line, external_plan_approval_request,
         external_approval_result, department, administrator, channel RESTART IDENTITY`,
    );
    await dataSource.query(`INSERT INTO channel ("defaultCurrencyCode") VALUES ('RUB')`);
    await dataSource.query(
        `INSERT INTO department ("erpId", name) VALUES ('dept-1', 'Department 1')`,
    );
    await dataSource.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('manager-1')`);
});

interface Seed {
    versionId: number;
    versionUuid: string;
}

async function submittedVersion(owner = '1'): Promise<Seed> {
    const versionUuid = randomUUID();
    const [{ id: planId }] = await dataSource.query(
        `INSERT INTO sales_plan (uuid, number, "periodStart", "periodEnd", "departmentErpId", "ownerAdministratorId")
         VALUES ($1, '0010000001', '2026-12-01', '2026-12-31', 'dept-1', $2) RETURNING id`,
        [randomUUID(), owner],
    );
    const [{ id: versionId }] = await dataSource.query(
        `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId", "submittedAt")
         VALUES ($1, $2, 1, 'submitted', 'orders', '1', now() - interval '5 minutes') RETURNING id`,
        [versionUuid, planId],
    );
    await dataSource.query(
        `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount)
         VALUES ($1, 'department', 'dept-1', 'turnover', 100000, 100000)`,
        [versionId],
    );
    return { versionId, versionUuid };
}

const requestRows = (): Promise<Array<{ status: string; versionNumber: number }>> =>
    dataSource.query(`SELECT status, "versionNumber" FROM external_plan_approval_request`);
const versionStatus = async (id: number): Promise<string> =>
    (await dataSource.query(`SELECT status FROM sales_plan_version WHERE id = $1`, [id]))[0].status;

describe('requesting an approval', () => {
    it('queues one request with the totals of the top lines and does nothing the second time', async () => {
        const { versionId } = await submittedVersion();
        await expect(requests.ensureRequested(ctx, versionId)).resolves.toBe('created');
        await expect(requests.ensureRequested(ctx, versionId)).resolves.toBe('unchanged');
        expect(await requestRows()).toEqual([{ status: 'queued', versionNumber: 1 }]);
        const [{ requestBody }] = await dataSource.query(
            `SELECT "requestBody" FROM external_plan_approval_request`,
        );
        expect(requestBody.salesPlan.totals).toEqual([{ metric: 'turnover', amount: 1000 }]);
    });

    it('creates exactly one request when the event and the sweep race', async () => {
        const { versionId } = await submittedVersion();
        await Promise.all([
            requests.ensureRequested(ctx, versionId),
            requests.ensureRequested(ctx, versionId),
            requests.sweep(ctx),
        ]);
        expect(await requestRows()).toHaveLength(1);
    });

    it('queues the version a lost event left without a request', async () => {
        const { versionId } = await submittedVersion();
        await expect(requests.sweep(ctx)).resolves.toBe(1);
        expect(await requestRows()).toHaveLength(1);
        expect(await versionStatus(versionId)).toBe('submitted');
    });

    it('returns a version whose owner has no ERP id to its author instead of waiting for ever', async () => {
        const { versionId } = await submittedVersion('999');
        await expect(requests.ensureRequested(ctx, versionId)).resolves.toBe('returned');
        expect(await requestRows()).toHaveLength(0);
        expect(await versionStatus(versionId)).toBe('returned');
    });
});

describe('applying the result', () => {
    async function accepted(): Promise<Seed & { approvalId: string; key: string }> {
        const seed = await submittedVersion();
        await requests.ensureRequested(ctx, seed.versionId);
        const approvalId = randomUUID();
        await dataSource.query(
            `UPDATE external_plan_approval_request SET status = 'accepted', "approvalId" = $1`,
            [approvalId],
        );
        const [{ idempotencyKey }] = await dataSource.query(
            `SELECT "idempotencyKey" FROM external_plan_approval_request`,
        );
        return { ...seed, approvalId, key: idempotencyKey };
    }

    const message = (
        s: { versionUuid: string; approvalId: string; key: string },
        over = {},
    ): string =>
        JSON.stringify(
            approvalEvent({
                entityId: s.versionUuid,
                causationId: s.key,
                payload: { approvalId: s.approvalId },
                ...over,
            }),
        );

    it('approves the version, completes the request and sets the effective version', async () => {
        const s = await accepted();
        await expect(results.tryHandle(ctx, message(s))).resolves.toBe('applied');
        expect(await versionStatus(s.versionId)).toBe('approved');
        expect((await requestRows())[0].status).toBe('completed');
        const [plan] = await dataSource.query(`SELECT "effectiveVersionId" FROM sales_plan`);
        expect(plan.effectiveVersionId).toBe(s.versionId);
    });

    it('ignores a redelivery of the same event', async () => {
        const s = await accepted();
        const value = message(s);
        await results.tryHandle(ctx, value);
        await expect(results.tryHandle(ctx, value)).resolves.not.toBe('applied');
        expect(await versionStatus(s.versionId)).toBe('approved');
    });

    it('stores a result for another version as stale and changes nothing', async () => {
        const s = await accepted();
        await expect(results.tryHandle(ctx, message(s, { entityVersion: 7 }))).resolves.toBe(
            'stale',
        );
        expect(await versionStatus(s.versionId)).toBe('submitted');
    });

    it('leaves an approval that is not a plan one to the order path', async () => {
        await accepted();
        const value = JSON.stringify(approvalEvent({ payload: { approvalId: randomUUID() } }));
        await expect(results.tryHandle(ctx, value)).resolves.toBeNull();
    });

    it('stores a decision the plan can no longer take as stale, not as applied', async () => {
        const s = await accepted();
        await dataSource.query(`UPDATE sales_plan_version SET status = 'cancelled' WHERE id = $1`, [
            s.versionId,
        ]);
        await expect(results.tryHandle(ctx, message(s))).resolves.toBe('stale');
        expect(await versionStatus(s.versionId)).toBe('cancelled');
        expect((await requestRows())[0].status).toBe('accepted');
        const [row] = await dataSource.query(`SELECT status FROM external_approval_result`);
        expect(row.status).toBe('stale');
    });

    it('applies two racing results once', async () => {
        const s = await accepted();
        const outcomes = await Promise.all([
            results.tryHandle(ctx, message(s)),
            results.tryHandle(
                ctx,
                message(s, { payload: { approvalId: s.approvalId, outcome: 'rejected' } }),
            ),
        ]);
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(['approved', 'rejected']).toContain(await versionStatus(s.versionId));
    });
});
