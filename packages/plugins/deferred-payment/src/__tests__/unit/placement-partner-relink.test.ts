import { describe, expect, it, vi } from 'vitest';
import type { Order, RequestContext } from '@vendure/core';

vi.mock('shared', async orig => ({
    ...(await orig<object>()),
    withAggregateLock: async (
        _c: unknown,
        ctx: unknown,
        key: string,
        fn: (c: unknown) => unknown,
    ) => {
        locks.push(key);
        return fn(ctx);
    },
}));

import { CreditPlacementService } from '../../credit-placement.service';

const locks: string[] = [];
const ctx = {} as RequestContext;
const order = { id: 9, customer: { id: 7 } } as unknown as Order;

function build(limits: Array<{ partnerId: number } | null>): CreditPlacementService {
    const queue = [...limits];
    return new CreditPlacementService(
        { withTransaction: (_c: unknown, fn: (c: unknown) => unknown) => fn(ctx) } as never,
        { getForCustomer: async () => ({ id: 3 }) } as never,
        { assess: async () => null } as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        { limitFor: async () => queue.shift() ?? null } as never,
    );
}

describe('place: the partner link is re-read under the partner lock', () => {
    it('retries on the new partner when the counterparty moved before the lock', async () => {
        locks.length = 0;
        const service = build([
            { partnerId: 1 },
            { partnerId: 2 },
            { partnerId: 2 },
            { partnerId: 2 },
        ]);
        Object.assign(service, {
            creditHolds: async () => ({ limitHold: false, overdueHold: false }),
        });
        Object.assign(service, { matrixCase: async () => null });
        Object.assign(service, { needsFloorApproval: async () => false });
        await service.place(ctx, { ...order, totalWithTax: 100 } as Order, 'invoice' as never);
        expect(locks.filter(k => k.startsWith('credit-exposure-partner:'))).toEqual([
            'credit-exposure-partner:1',
            'credit-exposure-partner:2',
        ]);
    });
});
