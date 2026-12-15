import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
    COUNTERPARTY_INACTIVE_CODE,
    InactiveCounterpartyOrderInterceptor,
    inactiveCounterpartyProcess,
} from '../../inactive-counterparty-order';

const query = vi.fn();
const connection = { getRepository: () => ({ query }) };
const injector = { get: () => connection };
const shop = { apiType: 'shop' };
const admin = { apiType: 'admin' };
const order = { id: 7 };

const interceptor = new InactiveCounterpartyOrderInterceptor();
const add = (ctx: object): Promise<void | string> =>
    interceptor.willAddItemToOrder(ctx as never, order as never, {} as never);
const adjust = (ctx: object, quantity: number): Promise<void | string> =>
    interceptor.willAdjustOrderLine(
        ctx as never,
        order as never,
        { quantity, orderLine: { quantity: 2 } } as never,
    );
const move = (ctx: object, from: string, to: string): unknown =>
    inactiveCounterpartyProcess.onTransitionStart?.(
        from as never,
        to as never,
        {
            ctx,
            order,
        } as never,
    );

beforeEach(() => {
    query.mockReset();
    interceptor.init(injector as never);
    inactiveCounterpartyProcess.init?.(injector as never);
});

describe('order under an inactive counterparty', () => {
    it('refuses adding an item and raising a quantity for a customer', async () => {
        query.mockResolvedValue([{ found: 1 }]);
        expect(await add(shop)).toBe(COUNTERPARTY_INACTIVE_CODE);
        expect(await adjust(shop, 3)).toBe(COUNTERPARTY_INACTIVE_CODE);
    });

    it('lets the customer lower or remove lines to clean the cart', async () => {
        query.mockResolvedValue([{ found: 1 }]);
        expect(await adjust(shop, 1)).toBeUndefined();
        expect(query).not.toHaveBeenCalled();
    });

    it('accepts an active counterparty and staff on the admin API', async () => {
        query.mockResolvedValue([]);
        expect(await add(shop)).toBeUndefined();
        query.mockResolvedValue([{ found: 1 }]);
        expect(await add(admin)).toBeUndefined();
    });

    it('refuses placement and payment, never later states or cancellation', async () => {
        query.mockResolvedValue([{ found: 1 }]);
        expect(await move(shop, 'AddingItems', 'ArrangingPayment')).toBe(
            COUNTERPARTY_INACTIVE_CODE,
        );
        expect(await move(shop, 'ArrangingPayment', 'PaymentSettled')).toBe(
            COUNTERPARTY_INACTIVE_CODE,
        );
        query.mockClear();
        for (const [from, to] of [
            ['PaymentSettled', 'Shipped'],
            ['PaymentSettled', 'Cancelled'],
            ['ArrangingPayment', 'AddingItems'],
        ]) {
            expect(await move(shop, from, to)).toBeUndefined();
        }
        expect(query).not.toHaveBeenCalled();
    });
});
