import { beforeEach, describe, expect, it, vi } from 'vitest';

let settled = '0';
let latest: object | undefined;
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async (_c: unknown, _x: unknown, sql: string) =>
        sql.includes('external_approval_request') ? (latest ? [latest] : []) : [{ settled }],
}));

import { OrderPaymentGuardService } from '../../order-payment-guard.service';

const ctx = {} as never;

function guard(
    terms: { limitControlled: boolean } | null,
    order: { totalWithTax: number } | null = { totalWithTax: 1000 },
): OrderPaymentGuardService {
    const connection = { getRepository: () => ({ findOne: async () => order }) };
    return new OrderPaymentGuardService(
        connection as never,
        { assess: async () => terms } as never,
    );
}

const approved = {
    status: 'completed',
    outcome: 'approved',
    withdrawn: false,
    reason: 'prepayment',
    current: true,
};

describe('OrderPaymentGuardService', () => {
    beforeEach(() => {
        latest = undefined;
    });

    it.each([
        ['approved', approved, false],
        ['withdrawn', { ...approved, withdrawn: true }, true],
        ['approved for an amount the order no longer has', { ...approved, current: false }, true],
        ['not-required', { ...approved, outcome: null, status: 'not-required' }, false],
        [
            'not-required for a changed amount',
            { ...approved, outcome: null, status: 'not-required', current: false },
            true,
        ],
        [
            'withdrawn not-required',
            { ...approved, outcome: null, status: 'not-required', withdrawn: true },
            true,
        ],
        ['rejected', { ...approved, outcome: 'rejected' }, true],
        ['returned', { ...approved, outcome: 'returned' }, true],
        ['an approved over-limit request', { ...approved, reason: null }, true],
    ])('an unpaid prepayment order with a %s request: blocked is %s', async (_n, row, blocked) => {
        settled = '0';
        latest = row;
        expect(await guard({ limitControlled: false }).blocksSend(ctx, 1)).toBe(blocked);
    });

    it('blocks an unpaid prepayment order', async () => {
        settled = '0';
        expect(await guard({ limitControlled: false }).blocksSend(ctx, 1)).toBe(true);
    });

    it('blocks a prepayment order that is paid only in part', async () => {
        settled = '999';
        expect(await guard({ limitControlled: false }).blocksSend(ctx, 1)).toBe(true);
    });

    it('lets a fully paid prepayment order through', async () => {
        settled = '1000';
        expect(await guard({ limitControlled: false }).blocksSend(ctx, 1)).toBe(false);
    });

    it('is prepaid when settled payments cover the total, whatever the customer terms', async () => {
        settled = '999';
        expect(await guard({ limitControlled: true }).isPrepaid(ctx, 1)).toBe(false);
        settled = '1000';
        expect(await guard({ limitControlled: true }).isPrepaid(ctx, 1)).toBe(true);
        expect(await guard(null, null).isPrepaid(ctx, 1)).toBe(false);
    });

    it('does not touch a customer with a limit and a payment delay', async () => {
        settled = '0';
        expect(await guard({ limitControlled: true }).blocksSend(ctx, 1)).toBe(false);
    });

    it('leaves an order without a counterparty to the other controls', async () => {
        settled = '0';
        expect(await guard(null).blocksSend(ctx, 1)).toBe(false);
        expect(await guard({ limitControlled: false }, null).blocksSend(ctx, 1)).toBe(false);
    });
});
