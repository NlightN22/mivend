import { describe, expect, it, vi } from 'vitest';
import { EntityNotFoundError, PERMISSIONS_METADATA_KEY } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { OrderLineDiscountAdminResolver } from '../../order-line-discount-admin.resolver';

const proto = OrderLineDiscountAdminResolver.prototype as unknown as Record<string, unknown>;
const allowed = (method: string): string[] =>
    Reflect.getMetadata(PERMISSIONS_METADATA_KEY, proto[method] as object) as string[];

describe('OrderLineDiscountAdminResolver permissions', () => {
    it('reading, reducing and reverting need the price adjustment right', () => {
        for (const m of [
            'reduceOrderLineDiscount',
            'revertOrderLineDiscount',
            'orderLineDiscounts',
        ]) {
            expect(allowed(m)).toEqual([CustomPermission.AdjustPriceWithinLimit.Permission]);
        }
    });
});

describe('OrderLineDiscountAdminResolver.orderLineDiscounts', () => {
    const ctx = {} as RequestContext;
    const build = (visible: string[]): OrderLineDiscountAdminResolver =>
        new OrderLineDiscountAdminResolver(
            {
                forOrderId: vi.fn(async () => [
                    { lineId: '1', productErpId: 'p1', percent: 4, reference: 100, effective: 96 },
                ]),
            } as never,
            {} as never,
            {
                readableIds: async (_c: unknown, ids: string[]) =>
                    new Set(ids.filter(i => visible.includes(i))),
            } as never,
        );

    it('returns the line discount percent with the two prices it is measured from', async () => {
        expect(await build(['9']).orderLineDiscounts(ctx, { orderId: '9' })).toEqual([
            { orderLineId: '1', discountPercent: 4, referencePrice: 100, unitPrice: 96 },
        ]);
    });

    it('answers an order outside the actor scope like a missing one', async () => {
        await expect(build([]).orderLineDiscounts(ctx, { orderId: '9' })).rejects.toBeInstanceOf(
            EntityNotFoundError,
        );
    });
});
