import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ApprovalHealthService } from '../../health/approval-health.service';

const { schema, extra } = testSchemaOptions('external_approvals_health');
let dataSource: DataSource;
let service: ApprovalHealthService;
const ctx = {} as RequestContext;

async function order(code: string, state: string, reason: string | null = null): Promise<number> {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" (code, "customFieldsApprovalstate", "customFieldsApprovalreason") VALUES ($1, $2, $3) RETURNING id`,
        [code, state, reason],
    );
    return id;
}

async function request(
    orderId: number,
    status: string,
    over: Record<string, unknown> = {},
): Promise<void> {
    await dataSource.query(
        `INSERT INTO external_approval_request ("orderId", number, status, outcome, "lastError", "httpStatus", "sentAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
            orderId,
            randomUUID(),
            status,
            over.outcome ?? null,
            over.lastError ?? null,
            over.httpStatus ?? null,
            over.sentAt ?? null,
        ],
    );
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE TABLE "order" (
        id SERIAL PRIMARY KEY, code varchar NOT NULL, "updatedAt" timestamp NOT NULL DEFAULT now(),
        "customFieldsApprovalstate" varchar NOT NULL DEFAULT 'NOT_REQUIRED', "customFieldsApprovalreason" text, "customFieldsApprovaldetail" text)`);
    await dataSource.query(`CREATE TABLE external_approval_request (
        id SERIAL PRIMARY KEY, "orderId" int NOT NULL, number varchar NOT NULL, status varchar NOT NULL,
        outcome varchar, "lastError" text, "httpStatus" int, "firstFailedAt" timestamptz, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_plan_approval_request (
        id SERIAL PRIMARY KEY, status varchar NOT NULL, outcome varchar, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_plan_cancel_request (
        id SERIAL PRIMARY KEY, status varchar NOT NULL, outcome varchar, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_slice_set_request (
        id SERIAL PRIMARY KEY, status varchar NOT NULL, outcome varchar, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_transfer_approval_request (
        id SERIAL PRIMARY KEY, status varchar NOT NULL, outcome varchar, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_reservation_approval_request (
        id SERIAL PRIMARY KEY, status varchar NOT NULL, outcome varchar, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_grant_approval_request (
        id SERIAL PRIMARY KEY, status varchar NOT NULL, outcome varchar, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_credit_term_approval_request (
        id SERIAL PRIMARY KEY, status varchar NOT NULL, outcome varchar, "sentAt" timestamptz,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(
        `CREATE TABLE external_territory_task_episode (id SERIAL PRIMARY KEY, "sendStatus" varchar NOT NULL DEFAULT 'idle')`,
    );
    await dataSource.query(
        `CREATE TABLE external_plan_review_task (id SERIAL PRIMARY KEY, "sendStatus" varchar NOT NULL DEFAULT 'idle')`,
    );
    await dataSource.query(
        `CREATE TABLE external_contract_term_task (id SERIAL PRIMARY KEY, "sendStatus" varchar NOT NULL DEFAULT 'idle')`,
    );
    await dataSource.query(
        `CREATE TABLE external_commitment_decision_task (id SERIAL PRIMARY KEY, "sendStatus" varchar NOT NULL DEFAULT 'idle')`,
    );
    // Add every table ApprovalHealthService reads, or the health tests fail on a fresh database.
    await dataSource.query(
        `CREATE TABLE external_commitment_warning_task (id SERIAL PRIMARY KEY, "sendStatus" varchar NOT NULL DEFAULT 'idle')`,
    );
    await dataSource.query(
        `CREATE TABLE external_partner_followup_task (id SERIAL PRIMARY KEY, "sendStatus" varchar NOT NULL DEFAULT 'idle')`,
    );
    await dataSource.query(
        `CREATE TABLE external_signed_copy_notice_task (id SERIAL PRIMARY KEY, "sendStatus" varchar NOT NULL DEFAULT 'idle')`,
    );
    await dataSource.query(
        `CREATE TABLE external_approval_result (id SERIAL PRIMARY KEY, status varchar NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
    service = new ApprovalHealthService({
        getRepository: () => ({ query: dataSource.manager.query.bind(dataSource.manager) }),
    } as never);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE "order", external_approval_request, external_plan_approval_request, external_plan_cancel_request, external_slice_set_request, external_transfer_approval_request, external_grant_approval_request, external_credit_term_approval_request, external_reservation_approval_request, external_territory_task_episode, external_plan_review_task, external_commitment_decision_task, external_commitment_warning_task, external_contract_term_task, external_partner_followup_task, external_signed_copy_notice_task, external_approval_result`,
    );
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

describe('ApprovalHealthService on Postgres', () => {
    it('counts sales plan part requests as waiting and approved next to the order ones', async () => {
        await dataSource.query(
            `INSERT INTO external_plan_approval_request (status, outcome, "sentAt") VALUES
             ('accepted', NULL, now() - interval '2 hours'), ('completed', 'approved', NULL), ('failed', NULL, NULL)`,
        );
        const health = await service.getHealth(ctx);
        expect(health.requests).toMatchObject({ waiting: 1, approved: 1, failed: 1 });
        expect(health.oldestWaitingSeconds).toBeGreaterThanOrEqual(7000);
    });

    it('counts requests and results and keeps foreign results out of the errors', async () => {
        const o = await order('1', 'AWAITING_APPROVAL');
        await request(o, 'accepted', { sentAt: new Date(Date.now() - 3600_000) });
        await request(o, 'completed', { outcome: 'approved' });
        await dataSource.query(
            `INSERT INTO external_approval_result (status) VALUES ('applied'), ('foreign'), ('rejected')`,
        );
        const health = await service.getHealth(ctx);
        expect(health.requests).toMatchObject({ waiting: 1, approved: 1 });
        expect(health.results).toMatchObject({ applied: 1, foreign: 1, errors: 1 });
        expect(health.oldestWaitingSeconds).toBeGreaterThanOrEqual(3600);
    });

    it('counts only recent rejected results as errors', async () => {
        await dataSource.query(
            `INSERT INTO external_approval_result (status, "createdAt") VALUES
             ('rejected', now() - interval '30 days'), ('rejected', now() - interval '1 day'), ('applied', now())`,
        );
        const health = await service.getHealth(ctx);
        expect(health.results).toMatchObject({ rejected: 2, applied: 1, errors: 1 });
    });

    it('lists failed, long-waiting and manager-decision problems and not fresh waits', async () => {
        const failed = await order('2', 'AWAITING_APPROVAL');
        await request(failed, 'failed', { lastError: 'timeout', httpStatus: 503 });
        const old = await order('3', 'AWAITING_APPROVAL');
        await request(old, 'accepted', { sentAt: new Date(Date.now() - 3 * 86400_000) });
        const fresh = await order('4', 'AWAITING_APPROVAL');
        await request(fresh, 'accepted', { sentAt: new Date() });
        await order('5', 'NEEDS_MANAGER_DECISION', 'APPROVAL_RETURNED');
        const health = await service.getHealth(ctx);
        expect(health.problems.map(p => [p.kind, p.orderCode, p.reasonCode, p.detail])).toEqual(
            expect.arrayContaining([
                ['FAILED_REQUEST', '2', null, 'timeout'],
                ['WAITING_TOO_LONG', '3', null, null],
                ['NEEDS_MANAGER_DECISION', '5', 'APPROVAL_RETURNED', null],
            ]),
        );
        expect(health.problems.some(p => p.orderCode === '4')).toBe(false);
        expect(health.problemsTruncated).toBe(false);
    });

    it('caps the problem list and signals truncation', async () => {
        for (let i = 0; i < 52; i++) await order(`n${i}`, 'NEEDS_MANAGER_DECISION', 'r');
        const health = await service.getHealth(ctx);
        expect(health.problems).toHaveLength(50);
        expect(health.problemsTruncated).toBe(true);
    });

    it('keeps the oldest long waits when there are more than the limit', async () => {
        for (let i = 0; i < 60; i++) {
            const id = await order(`w${i}`, 'NOT_REQUIRED');
            await request(id, 'accepted', { sentAt: new Date(Date.now() - (i + 2) * 86_400_000) });
        }
        const health = await service.getHealth(ctx);
        const codes = health.problems.map(p => p.orderCode);
        expect(codes).toContain('w59');
        expect(codes).not.toContain('w0');
        expect(health.problemsTruncated).toBe(true);
    });
});
