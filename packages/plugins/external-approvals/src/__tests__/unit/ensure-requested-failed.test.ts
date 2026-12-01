import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row {
    orderUuid: string;
    approvalType: string;
    version: number;
    bodyHash: string;
    status?: string;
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

import { bodyHash } from '../../canonical-json';
import type { ApprovalKind } from '../../approval-kind';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';

const kind: ApprovalKind = {
    approvalType: 'kind.a',
    load: async () => ({
        required: true,
        orderId: 7,
        orderUuid: 'order-uuid-1',
        approvalState: 'NEEDS_MANAGER_DECISION',
        facts: { amount: 1 },
    }),
    buildBody: facts => ({ facts }),
    findUnrequested: async () => [],
};

function service(): ExternalApprovalRequestService {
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
        [kind],
        { next: async () => '0000001' } as never,
        { instanceType: 'central' },
        { softReserveOrder: async () => 0 } as never,
    );
}

const ctx = {} as never;
const sameHash = bodyHash({ facts: { amount: 1 } });

describe('ensureRequested after a failed request', () => {
    beforeEach(() => {
        rows.length = 0;
        stateWrites.length = 0;
    });

    it('creates the next version when the latest row ended failed with the same body', async () => {
        rows.push({
            orderUuid: 'order-uuid-1',
            approvalType: 'kind.a',
            version: 1,
            bodyHash: sameHash,
            status: 'failed',
        });
        expect(await service().ensureRequested(ctx, 7)).toBe('created');
        expect(rows.map(r => r.version)).toEqual([1, 2]);
        expect(stateWrites).toEqual(['7']);
    });

    it('does not resend a rejected or returned result with the same body', async () => {
        rows.push({
            orderUuid: 'order-uuid-1',
            approvalType: 'kind.a',
            version: 1,
            bodyHash: sameHash,
            status: 'completed',
        });
        expect(await service().ensureRequested(ctx, 7)).toBe('unchanged');
        expect(rows).toHaveLength(1);
    });

    it('leaves an accepted request with the same body unchanged', async () => {
        rows.push({
            orderUuid: 'order-uuid-1',
            approvalType: 'kind.a',
            version: 1,
            bodyHash: sameHash,
            status: 'accepted',
        });
        expect(await service().ensureRequested(ctx, 7)).toBe('unchanged');
    });
});
