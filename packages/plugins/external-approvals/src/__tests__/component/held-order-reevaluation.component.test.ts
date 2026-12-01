import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row {
    orderUuid: string;
    approvalType: string;
    version: number;
    bodyHash: string;
}
const rows: Row[] = [];
const writes: string[] = [];
const settled: string[][] = [];

vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    withAggregateLock: (_c: unknown, ctx: unknown, _k: string, work: (x: unknown) => unknown) =>
        work(ctx),
    ctxQuery: async (_c: unknown, _ctx: unknown, _sql: string, params: string[]) =>
        rows.filter(r => r.orderUuid === params[0] && r.approvalType === params[1]),
}));
vi.mock('../../order-approval-settle', () => ({
    settleOrderApproval: async (_c: unknown, _ctx: unknown, _id: number, holds: string[]) => {
        settled.push(holds);
    },
}));
vi.mock('../../order-approval-state', () => ({
    stateAfter: () => 'AWAITING_APPROVAL',
    writeOrderApprovalState: async (_c: unknown, _ctx: unknown, _id: number, state: string) => {
        writes.push(state);
    },
}));

import type { ApprovalKind, ApprovalKindLoad } from '../../approval-kind';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';
import { RequestResweepService } from '../../request-resweep.service';

let current: ApprovalKindLoad;
const kind: ApprovalKind = {
    approvalType: 'floor',
    load: async () => current,
    buildBody: (_f, version) => ({ version }),
    findUnrequested: async () => [],
};

function requests(): ExternalApprovalRequestService {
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
    return new ExternalApprovalRequestService(
        {
            getRepository: () => ({ createQueryBuilder: () => ({ insert: () => insert }) }),
        } as never,
        [kind],
        { next: async () => '0000001' } as never,
        { instanceType: 'central' },
        { softReserveOrder: async () => 0 } as never,
    );
}

const hold: ApprovalKindLoad = {
    required: false,
    reason: 'no manager',
    managerDecision: {
        orderId: 7,
        approvalState: 'NEEDS_MANAGER_DECISION',
        code: 'FLOOR_NO_MANAGER',
    },
};
const required: ApprovalKindLoad = {
    required: true,
    orderId: 7,
    orderUuid: 'order-uuid-1',
    approvalState: 'NEEDS_MANAGER_DECISION',
    facts: { amount: 1 },
};

function sweep(ids: number[]): RequestResweepService {
    const connection = { getRepository: () => ({ query: async () => ids.map(id => ({ id })) }) };
    return new RequestResweepService(connection as never, requests(), {
        create: async () => ({}),
    } as never);
}

describe('held order re-evaluation', () => {
    beforeEach(() => {
        rows.length = 0;
        writes.length = 0;
        settled.length = 0;
    });

    it('requests the approval and awaits it once a manager is assigned', async () => {
        const svc = requests();
        current = hold;
        expect(await svc.ensureRequested({} as never, 7)).toBe('skipped');
        current = required;
        expect(await svc.ensureRequested({} as never, 7)).toBe('created');
        expect(rows).toHaveLength(1);
        expect(writes).toEqual(['AWAITING_APPROVAL']);
    });

    it('awaits a held credit order once a manager is assigned to the customer', async () => {
        const creditHold: ApprovalKindLoad = {
            required: false,
            reason: 'no manager',
            managerDecision: {
                orderId: 7,
                approvalState: 'NEEDS_MANAGER_DECISION',
                code: 'CREDIT_NO_MANAGER',
            },
        };
        current = creditHold;
        expect(await sweep([7]).reevaluateHeld()).toBe(0);
        expect(settled).toEqual([['CREDIT_NO_MANAGER']]);
        current = required;
        expect(await sweep([7]).reevaluateHeld()).toBe(1);
        expect(writes).toEqual(['AWAITING_APPROVAL']);
    });

    it('leaves a hold that still applies untouched and creates nothing', async () => {
        current = hold;
        expect(await sweep([7]).reevaluateHeld()).toBe(0);
        expect(rows).toHaveLength(0);
        expect(writes).toEqual([]);
        expect(settled).toEqual([['FLOOR_NO_MANAGER']]);
    });

    it('counts the orders that got a request from the sweep', async () => {
        current = required;
        expect(await sweep([7]).reevaluateHeld()).toBe(1);
        expect(writes).toEqual(['AWAITING_APPROVAL']);
    });
});
