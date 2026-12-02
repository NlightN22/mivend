import { describe, expect, it, vi } from 'vitest';

let latest: Array<{
    outcome: string | null;
    status?: string;
    withdrawn: boolean;
    current?: boolean;
}> = [];
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => latest,
}));

import type { CreditFactsResult } from '../../credit-facts.service';
import { OrderCreditGuardService } from '../../order-credit-guard.service';

const ctx = {} as never;
const required = {
    required: true,
    orderId: 7,
    approvalState: 'NOT_REQUIRED',
    facts: { orderUuid: 'u-1' },
};

function guard(loaded: unknown): OrderCreditGuardService {
    return new OrderCreditGuardService(
        {} as never,
        { load: async () => loaded as CreditFactsResult } as never,
    );
}

describe('OrderCreditGuardService', () => {
    it('does not block an order that is within the limit', async () => {
        expect(await guard({ required: false, reason: 'x' }).blocksSend(ctx, 7)).toBe(false);
    });

    it('blocks an over-limit order that no manager can request for', async () => {
        const loaded = {
            required: false,
            reason: 'x',
            managerDecision: { code: 'CREDIT_NO_MANAGER' },
        };
        expect(await guard(loaded).blocksSend(ctx, 7)).toBe(true);
    });

    it('blocks an over-limit order with no request, a pending one or a rejected one', async () => {
        for (const rows of [
            [],
            [{ outcome: null, withdrawn: false }],
            [{ outcome: 'rejected', withdrawn: false }],
        ]) {
            latest = rows;
            expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
        }
    });

    it('lets an approved request through and blocks a withdrawn one', async () => {
        latest = [{ outcome: 'approved', withdrawn: false }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(false);
        latest = [{ outcome: 'approved', withdrawn: true }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
    });

    it('lets a not-required answer through only for the current amount and not when withdrawn', async () => {
        const row = { outcome: null, status: 'not-required', withdrawn: false, current: true };
        latest = [row];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(false);
        latest = [{ ...row, current: false }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
        latest = [{ ...row, withdrawn: true }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
    });
});
