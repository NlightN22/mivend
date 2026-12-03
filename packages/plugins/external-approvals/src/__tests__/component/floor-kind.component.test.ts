import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FloorLoad } from '../../floor-facts.service';
import { floorFacts } from '../fixtures/floor-facts';

interface Row {
    orderUuid: string;
    approvalType: string;
    version: number;
    bodyHash: string;
    requestBody: { lines?: unknown[] };
}
const rows: Row[] = [];
const writes: Array<{ state: string; reason: string | null }> = [];
const settled: string[][] = [];

vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    withAggregateLock: (_c: unknown, ctx: unknown, _k: string, work: (x: unknown) => unknown) =>
        work(ctx),
    ctxQuery: async (_c: unknown, _ctx: unknown, _sql: string, params: string[]) =>
        rows
            .filter(r => r.orderUuid === params[0] && r.approvalType === params[1])
            .sort((a, b) => b.version - a.version)
            .slice(0, 1),
}));
vi.mock('../../order-approval-settle', () => ({
    settleOrderApproval: async (_c: unknown, _ctx: unknown, _id: number, holds: string[]) => {
        settled.push(holds);
    },
}));
vi.mock('../../order-approval-state', () => ({
    stateAfter: (_s: string, event: string) => (event === 'requested' ? 'AWAITING_APPROVAL' : _s),
    writeOrderApprovalState: async (
        _c: unknown,
        _ctx: unknown,
        _id: number,
        state: string,
        reason: string | null,
    ) => {
        writes.push({ state, reason });
    },
}));

import type { ApprovalKind } from '../../approval-kind';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';
import { FloorApprovalKind } from '../../floor-approval-kind';
import { FLOOR_NO_PRODUCT_ID_CODE } from '../../floor-facts';
import { FLOOR_APPROVAL_TYPE } from '../../types';

const creditKind: ApprovalKind = {
    approvalType: 'credit.limit-exceeded',
    load: async () => ({
        required: true,
        orderId: 7,
        orderUuid: floorFacts.orderUuid,
        approvalState: 'NOT_REQUIRED',
        facts: { limit: 1 },
    }),
    buildBody: (_f, version) => ({ approvalType: 'credit.limit-exceeded', version }),
    findUnrequested: async () => [],
};

function floorKind(load: FloorLoad): FloorApprovalKind {
    return new FloorApprovalKind(
        {} as never,
        { load: async () => load } as never,
        {
            enrich: async (_c: unknown, f: unknown) => f,
        } as never,
    );
}

const request: FloorLoad = {
    outcome: 'request',
    orderId: 7,
    orderUuid: floorFacts.orderUuid,
    approvalState: 'NOT_REQUIRED',
    approvalReason: null,
    facts: floorFacts,
};

function service(kinds: ApprovalKind[]): ExternalApprovalRequestService {
    const insert = {
        values: (v: Row) => ({
            orIgnore: () => ({
                execute: async () => {
                    rows.push(v);
                    return { raw: [{ id: rows.length }] };
                },
            }),
        }),
    };
    const connection = {
        getRepository: () => ({ createQueryBuilder: () => ({ insert: () => insert }) }),
    };
    return new ExternalApprovalRequestService(
        connection as never,
        kinds,
        { next: async () => '0000001' } as never,
        { instanceType: 'central' },
        { softReserveOrder: async () => 0 } as never,
    );
}

const ctx = {} as never;

describe('floor kind next to the credit kind', () => {
    beforeEach(() => {
        rows.length = 0;
        writes.length = 0;
        settled.length = 0;
    });

    it('an order over both limits gets one request per kind, each idempotent', async () => {
        const svc = service([creditKind, floorKind(request)]);
        expect(await svc.ensureRequested(ctx, 7)).toBe('created');
        expect(rows.map(r => [r.approvalType, r.version])).toEqual([
            ['credit.limit-exceeded', 1],
            [FLOOR_APPROVAL_TYPE, 1],
        ]);
        expect(await svc.ensureRequested(ctx, 7)).toBe('unchanged');
        expect(rows).toHaveLength(2);
    });

    it('a price change makes version 2 of the floor request only', async () => {
        await service([creditKind, floorKind(request)]).ensureRequested(ctx, 7);
        const cheaper = {
            ...request,
            facts: { ...floorFacts, lines: [{ ...floorFacts.lines[0], unitPrice: 9_000 }] },
        } as FloorLoad;
        await service([creditKind, floorKind(cheaper)]).ensureRequested(ctx, 7);
        expect(rows.map(r => [r.approvalType, r.version])).toEqual([
            ['credit.limit-exceeded', 1],
            [FLOOR_APPROVAL_TYPE, 1],
            [FLOOR_APPROVAL_TYPE, 2],
        ]);
    });

    it('holds an order whose product has no ERP id for a manager and sends nothing', async () => {
        const hold: FloorLoad = {
            outcome: 'decision',
            orderId: 7,
            approvalState: 'NOT_REQUIRED',
            approvalReason: null,
            code: FLOOR_NO_PRODUCT_ID_CODE,
        };
        expect(await service([floorKind(hold)]).ensureRequested(ctx, 7)).toBe('skipped');
        expect(rows).toHaveLength(0);
        expect(settled).toEqual([[FLOOR_NO_PRODUCT_ID_CODE]]);
    });

    it('hands the hold to the settle step in every approval state', async () => {
        for (const approvalState of ['AWAITING_APPROVAL', 'APPROVED'] as const) {
            settled.length = 0;
            const hold: FloorLoad = {
                outcome: 'decision',
                orderId: 7,
                approvalState,
                approvalReason: null,
                code: 'FLOOR_NO_MANAGER',
            };
            await service([floorKind(hold)]).ensureRequested(ctx, 7);
            expect(settled).toEqual([['FLOOR_NO_MANAGER']]);
        }
    });

    it('requests nothing for an order that needs no floor approval', async () => {
        const none: FloorLoad = { outcome: 'none', reason: 'no line below the floor' };
        expect(await service([floorKind(none)]).ensureRequested(ctx, 7)).toBe('skipped');
        expect(rows).toHaveLength(0);
    });
});
