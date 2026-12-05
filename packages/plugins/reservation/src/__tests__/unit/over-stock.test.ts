import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OrderLineShortOfStockResolver } from '../../over-stock/order-line-short-of-stock.resolver';

import {
    AllowOrderOverStockService,
    BACKORDER_THRESHOLD,
} from '../../over-stock/allow-order-over-stock.service';
import {
    OVER_STOCK_REFUSED,
    WarehouseStockCartInterceptor,
} from '../../over-stock/warehouse-stock-cart.interceptor';

const ctx = {} as RequestContext;

function interceptor(consequence: string, enabled = true): WarehouseStockCartInterceptor {
    const subject = new WarehouseStockCartInterceptor();
    subject.init({
        get: (token: { name: string }) =>
            token.name === 'CheckPolicyService'
                ? { resolve: async () => ({ consequence, enabled }) }
                : {
                      getViewerReservable: async () => ({
                          branchId: 'b1',
                          free: new Map([['v1', 3]]),
                      }),
                  },
    } as never);
    return subject;
}

const order = { lines: [{ productVariantId: 'v1', quantity: 2 }] } as never;
const add = (quantity: number) => ({ productVariant: { id: 'v1' }, quantity }) as never;

describe('WarehouseStockCartInterceptor', () => {
    it('lets any quantity into the cart while the cart policy only warns or is off', async () => {
        expect(await interceptor('warn').willAddItemToOrder(ctx, order, add(100))).toBeUndefined();
        expect(
            await interceptor('block', false).willAddItemToOrder(ctx, order, add(100)),
        ).toBeUndefined();
    });

    it('under a block policy counts what the cart already holds', async () => {
        const subject = interceptor('block');
        expect(await subject.willAddItemToOrder(ctx, order, add(1))).toBeUndefined();
        expect(await subject.willAddItemToOrder(ctx, order, add(2))).toBe(OVER_STOCK_REFUSED);
    });

    it('never refuses reducing a line', async () => {
        const line = { productVariantId: 'v1', quantity: 10 };
        expect(
            await interceptor('block').willAdjustOrderLine(ctx, order, {
                orderLine: line,
                quantity: 8,
            } as never),
        ).toBeUndefined();
    });
});

describe('AllowOrderOverStockService', () => {
    it.each([
        [0, 1],
        [BACKORDER_THRESHOLD, 0],
    ])('with threshold %i updates the settings %i times', async (current, updates) => {
        const settings = {
            getSettings: async () => ({ outOfStockThreshold: current }),
            updateSettings: vi.fn(),
        };
        await new AllowOrderOverStockService(
            settings as never,
            { create: async () => ctx } as never,
        ).onApplicationBootstrap();
        expect(settings.updateSettings).toHaveBeenCalledTimes(updates);
    });
});

describe('OrderLine.shortOfStock', () => {
    const rows = [
        { id: 1, variantId: 7, quantity: 5, placed: false, flagged: false },
        { id: 2, variantId: 8, quantity: 1, placed: false, flagged: true },
        { id: 3, variantId: 7, quantity: 9, placed: true, flagged: false },
        { id: 4, variantId: 8, quantity: 1, placed: true, flagged: true },
    ];

    it('judges a cart by live stock and a placed order by its stored finding', async () => {
        const resolver = new OrderLineShortOfStockResolver(
            { getRepository: () => ({ query: async () => rows }) } as never,
            {
                getViewerReservable: async () => ({
                    branchId: 'b1',
                    free: new Map([
                        ['7', 4],
                        ['8', 4],
                    ]),
                }),
            } as never,
        );
        const request = {} as RequestContext;
        const answers = await Promise.all(
            rows.map(r => resolver.shortOfStock(request, { id: r.id })),
        );
        expect(answers).toEqual([true, false, false, true]);
    });
});
