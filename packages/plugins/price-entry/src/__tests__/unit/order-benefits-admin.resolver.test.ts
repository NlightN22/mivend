import { describe, expect, it, vi } from 'vitest';
import { Permission } from '@vendure/common/lib/generated-types';
import { EntityNotFoundError, PERMISSIONS_METADATA_KEY } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { OrderBenefitsAdminResolver } from '../../order-benefits-admin.resolver';

const ctx = {} as RequestContext;
const read = { applied: [], next: [] };
const forStaffOrder = vi.fn(async () => read);
const build = (visible: string[]): OrderBenefitsAdminResolver =>
    new OrderBenefitsAdminResolver(
        { forStaffOrder } as never,
        {
            readableIds: async (_c: unknown, ids: string[]) =>
                new Set(ids.filter(i => visible.includes(i))),
        } as never,
    );

describe('OrderBenefitsAdminResolver', () => {
    it('needs the order read right', () => {
        const proto = OrderBenefitsAdminResolver.prototype as unknown as Record<string, unknown>;
        const allowed = Reflect.getMetadata(
            PERMISSIONS_METADATA_KEY,
            proto.orderBenefits as object,
        ) as string[];
        expect(allowed).toEqual([Permission.ReadOrder]);
    });

    it('reads a visible order', async () => {
        expect(await build(['9']).orderBenefits(ctx, { orderId: '9' })).toBe(read);
        expect(forStaffOrder).toHaveBeenCalledWith(ctx, '9');
    });

    it('refuses an order outside the scope without reading it', async () => {
        forStaffOrder.mockClear();
        await expect(build(['1']).orderBenefits(ctx, { orderId: '9' })).rejects.toBeInstanceOf(
            EntityNotFoundError,
        );
        expect(forStaffOrder).not.toHaveBeenCalled();
    });
});
