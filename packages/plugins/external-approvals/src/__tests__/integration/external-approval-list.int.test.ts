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

import { ExternalApprovalListService } from '../../list/external-approval-list.service';

const { schema, extra } = testSchemaOptions('external_approvals_list');
let dataSource: DataSource;
let visibleOrders: Set<string> | null = null;
let visibleParts: { wholePlanIds: number[] | null; anchorLineIds: number[] } = {
    wholePlanIds: null,
    anchorLineIds: [],
};
const ctx = { userHasPermissions: () => true } as unknown as RequestContext;

function service(): ExternalApprovalListService {
    return new ExternalApprovalListService(
        { getRepository: () => ({ manager: dataSource.manager }) } as never,
        {
            visibleIdsAmong: async (_ctx: unknown, ids: string[]) =>
                visibleOrders && new Set(ids.filter(id => visibleOrders?.has(id))),
        } as never,
        { visibleParts: async () => visibleParts } as never,
        { instanceType: 'central', baseUrl: 'https://approvals.example.com' },
    );
}

async function orderRequest(code: string, status: string, over: Record<string, unknown> = {}) {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" (code, "customFieldsCounterpartyid") VALUES ($1, $2) RETURNING id`,
        [code, over.counterpartyId ?? null],
    );
    await dataSource.query(
        `INSERT INTO external_approval_request (uuid, "orderId", number, status, outcome, "approvalId")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), id, code, status, over.outcome ?? null, over.approvalId ?? null],
    );
    return id as number;
}

async function planRequest(
    planNumber: string,
    status: string,
    approvalId: string | null = null,
    planId?: number,
    anchorLineId = 0,
) {
    if (!planId) {
        [{ id: planId }] = await dataSource.query(
            `INSERT INTO sales_plan ("departmentErpId") VALUES ('dep-1') RETURNING id`,
        );
    }
    const [{ id: partId }] = await dataSource.query(
        `INSERT INTO sales_plan_part ("planId", number, "anchorLineId") VALUES ($1, $2, $3) RETURNING id`,
        [planId, planNumber, anchorLineId],
    );
    await dataSource.query(
        `INSERT INTO external_plan_approval_request (uuid, "partId", status, "approvalId") VALUES ($1, $2, $3, $4)`,
        [randomUUID(), partId, status, approvalId],
    );
    return planId as number;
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
        id SERIAL PRIMARY KEY, code varchar NOT NULL, "customerId" int,
        "customFieldsCounterpartyid" varchar, "customFieldsTradingpointid" varchar)`);
    await dataSource.query(
        `CREATE TABLE customer (id SERIAL PRIMARY KEY, "customFieldsCounterpartyid" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE counterparty (id SERIAL PRIMARY KEY, "shortName" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE department (id SERIAL PRIMARY KEY, "erpId" varchar, name varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE sales_plan (id SERIAL PRIMARY KEY, "departmentErpId" varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE sales_plan_part (id SERIAL PRIMARY KEY, "planId" int, number varchar, "anchorLineId" int)`,
    );
    await dataSource.query(
        `CREATE TABLE sales_plan_line (id SERIAL PRIMARY KEY, "versionId" int, "parentLineId" int)`,
    );
    await dataSource.query(
        `CREATE TABLE sales_plan_cancellation (id SERIAL PRIMARY KEY, number varchar, "planId" int, "versionId" int)`,
    );
    await dataSource.query(`CREATE TABLE external_plan_cancel_request (
        id SERIAL PRIMARY KEY, uuid uuid NOT NULL, "cancellationId" int, status varchar NOT NULL, outcome varchar,
        "approvalId" varchar, "httpStatus" int, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(
        `CREATE TABLE sales_slice_set (id SERIAL PRIMARY KEY, code varchar, name varchar)`,
    );
    await dataSource.query(
        `CREATE TABLE sales_slice_set_approval (id SERIAL PRIMARY KEY, number varchar, "setId" int)`,
    );
    await dataSource.query(`CREATE TABLE external_slice_set_request (
        id SERIAL PRIMARY KEY, uuid uuid NOT NULL, "approvalRequestId" int, status varchar NOT NULL, outcome varchar,
        "approvalId" varchar, "httpStatus" int, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_approval_request (
        id SERIAL PRIMARY KEY, uuid uuid NOT NULL, "orderId" int NOT NULL, number varchar NOT NULL,
        status varchar NOT NULL, outcome varchar, "approvalId" varchar, "httpStatus" int, "requestBody" jsonb NOT NULL DEFAULT '{}', "approvalType" varchar,
        "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(`CREATE TABLE external_plan_approval_request (
        id SERIAL PRIMARY KEY, uuid uuid NOT NULL, "partId" int, status varchar NOT NULL, outcome varchar,
        "approvalId" varchar, "httpStatus" int, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await dataSource.query(
        `CREATE TABLE reservation_term_request (id SERIAL PRIMARY KEY, "orderId" varchar, number varchar)`,
    );
    await dataSource.query(`CREATE TABLE external_reservation_approval_request (
        id SERIAL PRIMARY KEY, uuid uuid NOT NULL, "termRequestId" int, status varchar NOT NULL, outcome varchar,
        "approvalId" varchar, "httpStatus" int, "createdAt" timestamp NOT NULL DEFAULT now())`);
});

beforeEach(async () => {
    visibleOrders = null;
    visibleParts = { wholePlanIds: null, anchorLineIds: [] };
    await dataSource.query(
        `TRUNCATE "order", customer, counterparty, department, sales_plan, sales_plan_part, external_approval_request, external_plan_approval_request, external_plan_cancel_request, sales_plan_cancellation, sales_plan_line, reservation_term_request, external_reservation_approval_request, sales_slice_set, sales_slice_set_approval, external_slice_set_request RESTART IDENTITY`,
    );
    await dataSource.query(`INSERT INTO counterparty ("shortName") VALUES ('customer-123')`);
    await dataSource.query(`INSERT INTO department ("erpId", name) VALUES ('dep-1', 'branch-a')`);
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

describe('ExternalApprovalListService on Postgres', () => {
    it('lists orders and plan parts with the state, the counterparty and the card link', async () => {
        await orderRequest('1001', 'accepted', { counterpartyId: '1', approvalId: 'ap-1' });
        await orderRequest('1002', 'queued');
        await planRequest('2001', 'completed');
        const page = await service().list(ctx, { sort: { documentNumber: 'ASC' } });
        expect(page.totalItems).toBe(3);
        expect(page.items.map(i => [i.type, i.documentNumber, i.state, i.subject])).toEqual([
            ['order', '1001', 'waiting', 'customer-123'],
            ['order', '1002', 'queued', null],
            ['plan', '2001', 'completed', 'branch-a'],
        ]);
        expect(page.items[0].approvalUrl).toBe('https://approvals.example.com/approvals/ap-1');
        expect(page.items[1].approvalUrl).toBeNull();
        expect(page.items[0]).not.toHaveProperty('lastError');
    });

    it('lists a reservation term request under its order and inside the order scope only', async () => {
        const mine = await orderRequest('40', 'accepted');
        const foreign = await orderRequest('41', 'accepted');
        for (const orderId of [mine, foreign]) {
            const [{ id }] = await dataSource.query(
                `INSERT INTO reservation_term_request ("orderId", number) VALUES ($1, $2) RETURNING id`,
                [String(orderId), `${orderId}-01`],
            );
            await dataSource.query(
                `INSERT INTO external_reservation_approval_request (uuid, "termRequestId", status) VALUES ($1, $2, 'accepted')`,
                [randomUUID(), id],
            );
        }
        visibleOrders = new Set([String(mine)]);
        visibleParts = { wholePlanIds: [], anchorLineIds: [] };

        const page = await service().list(ctx, { filter: { type: { eq: 'reservation' } } });

        expect(page.items.map(i => [i.documentNumber, i.requestNumber, i.state])).toEqual([
            ['40', `${mine}-01`, 'waiting'],
        ]);
    });

    it('filters by state and counts with take 0', async () => {
        await orderRequest('1', 'accepted');
        await orderRequest('2', 'completed', { outcome: 'approved' });
        const waiting = await service().list(ctx, {
            take: 0,
            filter: { state: { eq: 'waiting' } },
        });
        expect(waiting).toEqual({ items: [], totalItems: 1 });
        const approved = await service().list(ctx, { filter: { state: { in: ['approved'] } } });
        expect(approved.items.map(i => i.documentNumber)).toEqual(['2']);
    });

    it('shows only the orders and plans inside the caller scope', async () => {
        const mine = await orderRequest('10', 'accepted');
        await orderRequest('11', 'accepted');
        const plan = await planRequest('20', 'accepted');
        await planRequest('21', 'accepted');
        visibleOrders = new Set([String(mine)]);
        visibleParts = { wholePlanIds: [plan], anchorLineIds: [] };
        const page = await service().list(ctx, { sort: { documentNumber: 'ASC' } });
        expect(page.items.map(i => i.documentNumber)).toEqual(['10', '20']);
        expect(page.totalItems).toBe(2);
        visibleParts = { wholePlanIds: [], anchorLineIds: [] };
        expect((await service().list(ctx, {})).items.map(i => i.documentNumber)).toEqual(['10']);
    });

    it('counts exactly the visible rows and pages over them', async () => {
        const ids: number[] = [];
        for (let i = 0; i < 6; i++) ids.push(await orderRequest(String(500 + i), 'accepted'));
        visibleOrders = new Set([ids[0], ids[2], ids[4]].map(String));
        visibleParts = { wholePlanIds: [], anchorLineIds: [] };
        const first = await service().list(ctx, { take: 2, sort: { documentNumber: 'ASC' } });
        const second = await service().list(ctx, {
            take: 2,
            skip: 2,
            sort: { documentNumber: 'ASC' },
        });
        expect(first.totalItems).toBe(3);
        expect([...first.items, ...second.items].map(i => i.documentNumber)).toEqual([
            '500',
            '502',
            '504',
        ]);
        visibleOrders = new Set();
        expect(await service().list(ctx, {})).toEqual({ items: [], totalItems: 0 });
    });

    it('shows a part request by its anchor line, the own one and not the head one', async () => {
        const plan = await planRequest('30', 'accepted', null, undefined, 101);
        await planRequest('31', 'accepted', null, plan, 100);
        visibleParts = { wholePlanIds: [], anchorLineIds: [101] };
        const page = await service().list(ctx, {});
        expect(page.items.map(i => i.documentNumber)).toEqual(['30']);
        expect(page.totalItems).toBe(1);
    });

    it('shows a plan cancellation like the whole plan: by its top line, never by a line below', async () => {
        const planId = await planRequest('PLAN-01', 'accepted', null, undefined, 77);
        const [{ id: top }] = await dataSource.query(
            `INSERT INTO sales_plan_line ("versionId") VALUES (5) RETURNING id`,
        );
        const [{ id: cancellation }] = await dataSource.query(
            `INSERT INTO sales_plan_cancellation (number, "planId", "versionId") VALUES ('0010000009', $1, 5) RETURNING id`,
            [planId],
        );
        await dataSource.query(
            `INSERT INTO external_plan_cancel_request (uuid, "cancellationId", status) VALUES ($1, $2, 'accepted')`,
            [randomUUID(), cancellation],
        );
        visibleOrders = new Set();
        visibleParts = { wholePlanIds: [], anchorLineIds: [Number(top) + 100] };
        expect((await service().list(ctx, {})).totalItems).toBe(0);
        visibleParts = { wholePlanIds: [], anchorLineIds: [top] };
        expect((await service().list(ctx, {})).items).toMatchObject([
            { type: 'plan-cancel', documentNumber: '0010000009', documentId: String(planId) },
        ]);
    });

    it('lists a slice set approval by the set code and request number, for the owner of KPIs only', async () => {
        await dataSource.query(
            `INSERT INTO sales_slice_set (code, name) VALUES ('focus-brands', 'Focus brands')`,
        );
        await dataSource.query(
            `INSERT INTO sales_slice_set_approval (number, "setId") VALUES ('0010000004', 1)`,
        );
        await dataSource.query(
            `INSERT INTO external_slice_set_request (uuid, "approvalRequestId", status) VALUES ($1, 1, 'accepted')`,
            [randomUUID()],
        );
        expect((await service().list(ctx, {})).items).toMatchObject([
            {
                type: 'slice-set',
                documentId: 'focus-brands',
                documentNumber: '0010000004',
                state: 'waiting',
            },
        ]);
    });

    it('answers hostile filter input as a bound value and rejects unknown fields', async () => {
        await orderRequest('1', 'accepted');
        const hostile = await service().list(ctx, {
            filter: { documentNumber: { contains: `'; DROP TABLE "order"; --` } },
        });
        expect(hostile.totalItems).toBe(0);
        await expect(
            service().list(ctx, { filter: { requestBody: { eq: 'x' } } as never }),
        ).rejects.toThrow();
        await expect(
            service().list(ctx, { sort: { approvalId: 'ASC' } as never }),
        ).rejects.toThrow();
    });

    it('clamps take to the page ceiling', async () => {
        for (let i = 0; i < 3; i++) await orderRequest(String(i), 'accepted');
        const page = await service().list(ctx, { take: 100000, skip: -5 });
        expect(page.items).toHaveLength(3);
    });
});
