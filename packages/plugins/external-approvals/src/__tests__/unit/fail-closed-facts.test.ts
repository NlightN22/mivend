import { beforeEach, describe, expect, it, vi } from 'vitest';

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

let assessed: { limitControlled: boolean; exceeded: boolean } | null = null;

describe('credit facts fail closed', () => {
    beforeEach(() => {
        assessed = null;
    });

    const service = (counterparty: unknown): CreditFactsService =>
        new CreditFactsService(
            { getRepository: () => ({ findOne: async () => ({ id: 7 }) }) } as never,
            { getForCustomer: async () => counterparty } as never,
            { sumUnconfirmedRubles: async () => 0 } as never,
            {
                daysFor: async () => 0,
                pictureFor: async () => ({ days: 0, amountKopecks: 0, documents: null }),
            } as never,
            { assess: async () => assessed } as never,
        );
    const set = (over: object = {}): void => {
        orderRow = {
            ...base,
            uuid: 'u-1',
            overLimit: true,
            excessPlaced: true,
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

    it('requires a request when the live exposure exceeds the limit though the stored placement did not', async () => {
        set({ overLimit: false, route: 'erp-now' });
        assessed = { limitControlled: true, exceeded: true };
        const counterparty = { id: 1, erpId: 'c', creditLimit: 100, managerErpId: 'm' };
        expect(await service(counterparty).load(ctx, 7)).toMatchObject({ required: true });
    });

    it('holds a live over-limit order that has no assigned manager', async () => {
        set({ overLimit: false, route: 'erp-now' });
        assessed = { limitControlled: true, exceeded: true };
        expect(await service({ creditLimit: 100, managerErpId: null }).load(ctx, 7)).toMatchObject({
            managerDecision: { code: 'CREDIT_NO_MANAGER' },
        });
    });

    it('does not ask for a request when the live check is within the limit or the card pays the excess', async () => {
        set({ overLimit: false, route: 'erp-now' });
        assessed = { limitControlled: true, exceeded: false };
        expect(await service({ creditLimit: 100 }).load(ctx, 7)).toMatchObject({ required: false });
        set({ overLimit: false, route: 'after-payment' });
        assessed = { limitControlled: true, exceeded: true };
        expect(await service({ creditLimit: 100 }).load(ctx, 7)).toMatchObject({ required: false });
    });

    describe('prepayment', () => {
        const prepayer = { id: 1, erpId: 'c', creditLimit: 0, creditBalance: 0, managerErpId: 'm' };
        const unpaid = (over: object = {}): void =>
            set({ overLimit: false, route: 'erp-now', unpaid: true, ...over });

        it('requests a prepayment approval with limit 0 only on the explicit staff action', async () => {
            unpaid();
            assessed = { limitControlled: false, exceeded: false };
            expect(
                await service({ ...prepayer, creditLimit: 500 }).load(ctx, 7, true),
            ).toMatchObject({
                required: true,
                facts: { reason: 'prepayment', creditLimitRubles: 0 },
            });
        });

        it('never requests an unpaid prepayment order automatically', async () => {
            unpaid();
            assessed = { limitControlled: false, exceeded: false };
            expect(await service(prepayer).load(ctx, 7)).toMatchObject({ required: false });
            expect(await service({ ...prepayer, creditLimit: 500 }).load(ctx, 7)).toMatchObject({
                required: false,
            });
        });

        it('does not request for a paid or card order, even on the explicit action', async () => {
            assessed = { limitControlled: false, exceeded: false };
            unpaid({ unpaid: false });
            expect(await service(prepayer).load(ctx, 7, true)).toMatchObject({ required: false });
            unpaid({ route: 'after-payment' });
            expect(await service(prepayer).load(ctx, 7, true)).toMatchObject({ required: false });
        });

        it('holds an unpaid prepayment order that has no assigned manager on the explicit action', async () => {
            unpaid();
            assessed = { limitControlled: false, exceeded: false };
            expect(
                await service({ ...prepayer, managerErpId: null }).load(ctx, 7, true),
            ).toMatchObject({ managerDecision: { code: 'CREDIT_NO_MANAGER' } });
        });

        it('keeps the over-limit flow for a customer with a limit', async () => {
            unpaid();
            assessed = { limitControlled: true, exceeded: true };
            const loaded = await service({ ...prepayer, creditLimit: 100 }).load(ctx, 7);
            expect(loaded).toMatchObject({ required: true, facts: { creditLimitRubles: 100 } });
            expect(loaded).not.toHaveProperty('facts.reason');
        });
    });
});
