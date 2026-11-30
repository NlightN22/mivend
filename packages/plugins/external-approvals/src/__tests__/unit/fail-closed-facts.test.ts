import { describe, expect, it, vi } from 'vitest';

let orderRow: Record<string, unknown> | undefined;
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => (orderRow ? [orderRow] : []),
    ctxQueryBounded: async () => [],
}));

import { CreditFactsService } from '../../credit-facts.service';
import { FloorFactsService } from '../../floor-facts.service';

const ctx = {} as never;
const base = {
    id: 7,
    code: 'ORD-7',
    state: 'ArrangingPayment',
    currencyCode: 'RUB',
    customerId: 5,
};

describe('floor facts fail closed', () => {
    const below = [
        { productVariantId: '1', sku: 'a', status: 'below-floor', quantity: 1, unitPrice: 1 },
    ];
    const service = (counterparty: unknown, lines: unknown[] = below): FloorFactsService =>
        new FloorFactsService(
            {} as never,
            { getForCustomer: async () => counterparty } as never,
            { forOrder: async () => lines } as never,
        );
    const set = (over: object = {}): void => {
        orderRow = { ...base, uuid: 'u-1', approvalState: 'NOT_REQUIRED', ...over };
    };

    it.each([
        ['no counterparty', null],
        ['no assigned manager', { erpId: 'c', managerErpId: null }],
    ])('holds a below-floor order with %s', async (_n, counterparty) => {
        set();
        expect(await service(counterparty).load(ctx, 7)).toMatchObject({
            outcome: 'decision',
            code: 'FLOOR_NO_MANAGER',
        });
    });

    it('holds a below-floor order without a customer or uuid', async () => {
        set({ customerId: null });
        expect(await service(null).load(ctx, 7)).toMatchObject({ code: 'FLOOR_NO_MANAGER' });
        set({ uuid: null });
        expect(await service({ managerErpId: 'm' }).load(ctx, 7)).toMatchObject({
            code: 'FLOOR_NO_MANAGER',
        });
    });

    it('lets an order with no line below the floor pass even without a manager', async () => {
        set();
        expect(await service(null, []).load(ctx, 7)).toMatchObject({ outcome: 'none' });
    });
});

describe('credit facts fail closed', () => {
    const service = (counterparty: unknown): CreditFactsService =>
        new CreditFactsService(
            {} as never,
            { getForCustomer: async () => counterparty } as never,
            { sumUnconfirmedRubles: async () => 0 } as never,
            { daysFor: async () => 0 } as never,
        );
    const set = (over: object = {}): void => {
        orderRow = {
            ...base,
            uuid: 'u-1',
            overLimit: true,
            approvalState: 'NOT_REQUIRED',
            ...over,
        };
    };

    it.each([
        ['no counterparty', null],
        ['no assigned manager', { creditLimit: 100, managerErpId: null }],
    ])('holds an over-limit order with %s', async (_n, counterparty) => {
        set();
        expect(await service(counterparty).load(ctx, 7)).toMatchObject({
            required: false,
            managerDecision: { code: 'CREDIT_NO_MANAGER' },
        });
    });

    it('does not hold a prepayment customer or an order within the limit', async () => {
        set();
        expect(
            await service({ creditLimit: 0, managerErpId: null }).load(ctx, 7),
        ).not.toHaveProperty('managerDecision');
        set({ overLimit: false });
        expect(await service(null).load(ctx, 7)).not.toHaveProperty('managerDecision');
    });
});
