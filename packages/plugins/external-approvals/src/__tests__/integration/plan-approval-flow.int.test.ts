import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    PlanPartRequestPort,
    PLANNING_MODEL_ENTITIES,
    SalesPlan,
    SalesPlanLifecycleService,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesPlanPart,
    SalesPlanPartDecisionService,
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

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalPlanApprovalRequest } from '../../entities/external-plan-approval-request.entity';
import { PlanApprovalRequestService } from '../../plan/plan-approval-request.service';
import { PlanFactsService } from '../../plan/plan-facts.service';
import { PlanResultHandler } from '../../plan/plan-result.handler';
import { approvalEvent } from '../fixtures/approval-event';

// Real Postgres: the unique part revision and the plan lock decide who wins when requests or results race.
let dataSource: DataSource;
let requests: PlanApprovalRequestService;
let results: PlanResultHandler;
let port: PlanPartRequestPort;

const { schema, extra } = testSchemaOptions('external_plan_approvals');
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
        `CREATE TABLE organization_requisites ("erpId" varchar PRIMARY KEY, "legalName" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE administrator (id serial PRIMARY KEY, "firstName" varchar, "lastName" varchar, "customFieldsErpid" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE channel (id serial PRIMARY KEY, "defaultCurrencyCode" varchar)`,
    );
    const connection = createTestConnection(dataSource);
    port = new PlanPartRequestPort();
    const parts = new SalesPlanPartDecisionService(
        connection,
        new SalesPlanLifecycleService(connection),
    );
    requests = new PlanApprovalRequestService(connection, new PlanFactsService(connection), port, {
        instanceType: 'central',
        sourceId: 'mivend',
    });
    requests.onApplicationBootstrap();
    results = new PlanResultHandler(connection, parts);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE sales_plan, sales_plan_version, sales_plan_line, sales_plan_allocation, sales_plan_part, external_plan_approval_request,
         external_approval_result, department, organization_requisites, administrator, channel RESTART IDENTITY`,
    );
    await dataSource.query(
        `INSERT INTO organization_requisites ("erpId", "legalName") VALUES ('org-1', 'Alpha')`,
    );
    await dataSource.query(`INSERT INTO channel ("defaultCurrencyCode") VALUES ('RUB')`);
    await dataSource.query(
        `INSERT INTO department ("erpId", name) VALUES ('dept-1', 'Department 1')`,
    );
    await dataSource.query(
        `INSERT INTO administrator ("firstName", "lastName", "customFieldsErpid") VALUES ('Ann', 'Manager', 'manager-1'), ('No', 'Erp', NULL)`,
    );
});

interface Seed {
    partId: number;
    partUuid: string;
    versionId: number;
}

async function submittedPart(submitter = '1', revision = 1, company = false): Promise<Seed> {
    const [{ id: planId }] = await dataSource.query(
        `INSERT INTO sales_plan (uuid, number, "periodStart", "periodEnd", "departmentErpId", "ownerAdministratorId")
         VALUES ($1, '0010000001', '2026-12-01', '2026-12-31', $2, '1') RETURNING id`,
        [randomUUID(), company ? null : 'dept-1'],
    );
    const [{ id: versionId }] = await dataSource.query(
        `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId", justification)
         VALUES ($1, $2, 1, 'draft', 'orders', '1', 'Why') RETURNING id`,
        [randomUUID(), planId],
    );
    const [{ id: lineId }] = await dataSource.query(
        `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount)
         VALUES ($1, $2, $3, 'turnover', 123456789, 123456789) RETURNING id`,
        [versionId, company ? 'company' : 'department', company ? 'org-1' : 'dept-1'],
    );
    const partUuid = randomUUID();
    const [{ id: partId }] = await dataSource.query(
        `INSERT INTO sales_plan_part (uuid, "planId", "versionId", "anchorLineId", ordinal, number, kind, revision, status, "submittedByAdministratorId")
         VALUES ($1, $2, $3, $4, 1, '0010000001-01-01', $7, $5, 'submitted', $6) RETURNING id`,
        [
            partUuid,
            planId,
            versionId,
            lineId,
            revision,
            submitter,
            company ? 'company' : 'department',
        ],
    );
    return { partId, partUuid, versionId };
}

const requestRows = (): Promise<Array<{ status: string; partRevision: number }>> =>
    dataSource.query(
        `SELECT status, "partRevision" FROM external_plan_approval_request ORDER BY id`,
    );
const partState = async (id: number): Promise<{ status: string; returnComment: string | null }> =>
    (
        await dataSource.query(
            `SELECT status, "returnComment" FROM sales_plan_part WHERE id = $1`,
            [id],
        )
    )[0];
const versionStatus = async (id: number): Promise<string> =>
    (await dataSource.query(`SELECT status FROM sales_plan_version WHERE id = $1`, [id]))[0].status;

describe('requesting an approval for a part', () => {
    it('queues one request keyed by the part uuid and its revision, with decimal totals', async () => {
        const seed = await submittedPart();
        await requests.enqueue(ctx, seed.partId);
        await requests.enqueue(ctx, seed.partId);
        expect(await requestRows()).toEqual([{ status: 'queued', partRevision: 1 }]);
        const [{ requestBody }] = await dataSource.query(
            `SELECT "requestBody" FROM external_plan_approval_request`,
        );
        expect(requestBody).toMatchObject({
            approvalType: 'sales-plan.approval',
            documentId: seed.partUuid,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'manager-1' },
        });
        expect(requestBody.salesPlan).toMatchObject({
            number: '0010000001-01-01',
            scope: { kind: 'department', subjectName: 'Department 1' },
            totals: [{ metric: 'turnover', amount: '1234567.89' }],
        });
    });

    it('names a company part by the company: department-level scope, the company as the department', async () => {
        const seed = await submittedPart('1', 1, true);
        await requests.enqueue(ctx, seed.partId);
        const [{ requestBody }] = await dataSource.query(
            `SELECT "requestBody" FROM external_plan_approval_request`,
        );
        expect(requestBody.salesPlan).toMatchObject({
            scope: { kind: 'department', subjectName: 'Alpha' },
            department: { id: 'org-1', name: 'Alpha' },
        });
    });

    it('queues a second request for the next revision and creates exactly one when enqueued twice at once', async () => {
        const seed = await submittedPart();
        await Promise.all([requests.enqueue(ctx, seed.partId), requests.enqueue(ctx, seed.partId)]);
        await dataSource.query(`UPDATE sales_plan_part SET revision = 2 WHERE id = $1`, [
            seed.partId,
        ]);
        await requests.enqueue(ctx, seed.partId);
        expect(await requestRows()).toHaveLength(2);
    });

    it('refuses a submitter without an ERP user id and writes nothing for a part that is not waiting', async () => {
        const seed = await submittedPart('2');
        await expect(requests.enqueue(ctx, seed.partId)).rejects.toThrow(/ERP user id/);
        await dataSource.query(
            `UPDATE sales_plan_part SET status = 'approved', "submittedByAdministratorId" = '1'`,
        );
        await requests.enqueue(ctx, seed.partId);
        expect(await requestRows()).toHaveLength(0);
    });

    it('is reached through the port the sales planning plugin calls inside its transaction', async () => {
        const seed = await submittedPart();
        await port.enqueue(ctx, seed.partId);
        expect(await requestRows()).toHaveLength(1);
    });
});

describe('applying the result', () => {
    async function accepted(): Promise<Seed & { approvalId: string; key: string }> {
        const seed = await submittedPart();
        await requests.enqueue(ctx, seed.partId);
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
        s: { partUuid: string; approvalId: string; key: string },
        over: Parameters<typeof approvalEvent>[0] = {},
    ): string =>
        JSON.stringify(
            approvalEvent({
                entityId: s.partUuid,
                causationId: s.key,
                payload: { approvalId: s.approvalId },
                ...over,
            }),
        );

    it('approves the part, completes the request and approves the plan version with the root part', async () => {
        const s = await accepted();
        await expect(results.tryHandle(ctx, message(s))).resolves.toBe('applied');
        expect((await partState(s.partId)).status).toBe('approved');
        expect((await requestRows())[0].status).toBe('completed');
        expect(await versionStatus(s.versionId)).toBe('approved');
    });

    it('returns the part to its author with the approver comment and leaves the version a draft', async () => {
        const s = await accepted();
        const event = {
            payload: {
                approvalId: s.approvalId,
                outcome: 'returned' as const,
                decisions: [
                    {
                        step: 's1',
                        userId: 'u',
                        action: 'return' as const,
                        comment: 'Fix it',
                        decidedAt: '2026-01-01T10:00:00Z',
                    },
                ],
            },
        };
        await expect(results.tryHandle(ctx, message(s, event))).resolves.toBe('applied');
        expect(await partState(s.partId)).toEqual({ status: 'returned', returnComment: 'Fix it' });
        expect(await versionStatus(s.versionId)).toBe('draft');
    });

    it('returns the part to its author when the service ends the request as cancelled', async () => {
        const s = await accepted();
        const event = { payload: { approvalId: s.approvalId, outcome: 'cancelled' as const } };
        await expect(results.tryHandle(ctx, message(s, event))).resolves.toBe('applied');
        expect(await partState(s.partId)).toEqual({
            status: 'returned',
            returnComment: 'cancelled by the approvals service',
        });
    });

    it('ignores a redelivery of the same event', async () => {
        const s = await accepted();
        const value = message(s);
        await results.tryHandle(ctx, value);
        await expect(results.tryHandle(ctx, value)).resolves.not.toBe('applied');
        expect((await partState(s.partId)).status).toBe('approved');
    });

    it('stores a result for another revision as stale and changes nothing', async () => {
        const s = await accepted();
        await expect(results.tryHandle(ctx, message(s, { entityVersion: 7 }))).resolves.toBe(
            'stale',
        );
        expect((await partState(s.partId)).status).toBe('submitted');
    });

    it('stores a decision for a part that is no longer waiting as stale, not as applied', async () => {
        const s = await accepted();
        await dataSource.query(`UPDATE sales_plan_part SET status = 'returned' WHERE id = $1`, [
            s.partId,
        ]);
        await expect(results.tryHandle(ctx, message(s))).resolves.toBe('stale');
        expect((await requestRows())[0].status).toBe('accepted');
        const [row] = await dataSource.query(`SELECT status FROM external_approval_result`);
        expect(row.status).toBe('stale');
    });

    it('leaves an approval that is not a plan one to the order path', async () => {
        await accepted();
        const value = JSON.stringify(approvalEvent({ payload: { approvalId: randomUUID() } }));
        await expect(results.tryHandle(ctx, value)).resolves.toBeNull();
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
        expect(['approved', 'rejected']).toContain((await partState(s.partId)).status);
    });
});
