import { describe, expect, it, vi } from 'vitest';

let settled = '0';
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => [{ settled }],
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

describe('OrderPaymentGuardService', () => {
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
