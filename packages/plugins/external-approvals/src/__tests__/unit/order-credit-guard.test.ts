import { describe, expect, it, vi } from 'vitest';

let latest: Array<Record<string, unknown>> = [];
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => latest,
}));

import type { CreditFactsResult } from '../../credit-facts.service';
import { buildCreditRequestBody } from '../../credit-request-body';
import { OrderCreditGuardService } from '../../order-credit-guard.service';
import { bodyOptions, excessFacts } from '../fixtures/credit-facts';

const ctx = {} as never;
const required = {
    required: true,
    orderId: 7,
    approvalState: 'NOT_REQUIRED',
    facts: excessFacts,
};
const bothCredit = buildCreditRequestBody(excessFacts, 1, bodyOptions).credit;
const approved = { outcome: 'approved', withdrawn: false, current: true, credit: bothCredit };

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

    it('blocks an order with no request, a pending one or a rejected one', async () => {
        for (const rows of [
            [],
            [{ ...approved, outcome: null }],
            [{ ...approved, outcome: 'rejected' }],
        ]) {
            latest = rows;
            expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
        }
    });

    it('lets an approved request through and blocks a withdrawn one', async () => {
        latest = [approved];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(false);
        latest = [{ ...approved, withdrawn: true }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
    });

    it('lets a not-required answer through only for the current amount and not when withdrawn', async () => {
        const row = {
            outcome: null,
            status: 'not-required',
            withdrawn: false,
            current: true,
            credit: bothCredit,
        };
        latest = [row];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(false);
        latest = [{ ...row, current: false }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
        latest = [{ ...row, withdrawn: true }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
        latest = [{ ...row, credit: { ...bothCredit, overdueDays: 0, triggers: undefined } }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
    });

    it('blocks an approval given for another order total', async () => {
        latest = [{ ...approved, current: false }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
    });

    it('blocks when a control fires that the approval did not cover, releases when fewer fire', async () => {
        latest = [{ ...approved, credit: { ...bothCredit, overdueDays: 0, triggers: undefined } }];
        expect(await guard(required).blocksSend(ctx, 7)).toBe(true);
        latest = [approved];
        const overdueOnly = {
            ...required,
            facts: { ...excessFacts, creditBalanceRubles: 0, openUnconfirmedRubles: 0 },
        };
        expect(await guard(overdueOnly).blocksSend(ctx, 7)).toBe(false);
    });
});
