import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row {
    orderUuid: string;
    approvalType: string;
    version: number;
    bodyHash: string;
}
const rows: Row[] = [];
const stateWrites: string[] = [];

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
vi.mock('../../order-approval-state', () => ({
    stateAfter: (s: string) => s,
    writeOrderApprovalState: async (_c: unknown, _ctx: unknown, id: number) => {
        stateWrites.push(String(id));
    },
}));

import type { ApprovalKind } from '../../approval-kind';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';

function fakeKind(approvalType: string, required = true): ApprovalKind {
    return {
        approvalType,
        load: async () =>
            required
                ? {
                      required: true,
                      orderId: 7,
                      orderUuid: 'order-uuid-1',
                      approvalState: 'NOT_REQUIRED',
                      facts: { amount: 1 },
                  }
                : { required: false, reason: 'no' },
        buildBody: (facts, version) => ({ approvalType, facts, version }),
        findUnrequested: async () => [],
    };
}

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

describe('ensureRequested per approval kind', () => {
    beforeEach(() => {
        rows.length = 0;
        stateWrites.length = 0;
    });

    it('creates one request for a single kind and is idempotent', async () => {
        const svc = service([fakeKind('kind.a')]);
        expect(await svc.ensureRequested(ctx, 7)).toBe('created');
        expect(await svc.ensureRequested(ctx, 7)).toBe('unchanged');
        expect(rows.map(r => r.approvalType)).toEqual(['kind.a']);
    });

    it('creates two independent requests for one order, each idempotent', async () => {
        const svc = service([fakeKind('kind.a'), fakeKind('kind.b')]);
        expect(await svc.ensureRequested(ctx, 7)).toBe('created');
        expect(rows.map(r => [r.approvalType, r.version])).toEqual([
            ['kind.a', 1],
            ['kind.b', 1],
        ]);
        expect(await svc.ensureRequested(ctx, 7)).toBe('unchanged');
        expect(rows).toHaveLength(2);
    });

    it('skips a kind that is not required without touching the other', async () => {
        const svc = service([fakeKind('kind.a', false), fakeKind('kind.b')]);
        expect(await svc.ensureRequested(ctx, 7)).toBe('created');
        expect(rows.map(r => r.approvalType)).toEqual(['kind.b']);
    });

    it('skips when no kind requires approval', async () => {
        expect(await service([fakeKind('kind.a', false)]).ensureRequested(ctx, 7)).toBe('skipped');
    });
});
