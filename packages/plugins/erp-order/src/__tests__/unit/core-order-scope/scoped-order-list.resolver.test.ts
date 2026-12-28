import { describe, expect, it, Mock, vi } from 'vitest';
import { EntityNotFoundError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import {
    ScopedAllocationOrderLineResolver,
    ScopedCustomerOrdersResolver,
    ScopedOrderLineOrderResolver,
    ScopedOrdersResolver,
} from '../../../core-order-scope/scoped-order-list.resolver';

const ctx = (superAdmin: boolean): RequestContext =>
    ({ userHasPermissions: () => superAdmin }) as unknown as RequestContext;
interface DepsResult {
    visibility: {
        findVisible: Mock<() => Promise<{ items: never[]; totalItems: number }>>;
        readableIds: Mock<(_c: unknown, ids: unknown[]) => Promise<Set<string>>>;
    };
    orderService: {
        findAll: Mock<() => Promise<{ items: never[]; totalItems: number }>>;
        findByCustomerId: Mock<() => Promise<{ items: never[]; totalItems: number }>>;
        findOneByOrderLineId: Mock<() => Promise<{ id: string }>>;
    };
}

function deps(visible: string[] = []): DepsResult {
    const visibility = {
        findVisible: vi.fn(async () => ({ items: [], totalItems: 0 })),
        readableIds: vi.fn(
            async (_c: unknown, ids: unknown[]) =>
                new Set(ids.map(String).filter(id => visible.includes(id))),
        ),
    };
    const orderService = {
        findAll: vi.fn(async () => ({ items: [], totalItems: 0 })),
        findByCustomerId: vi.fn(async () => ({ items: [], totalItems: 0 })),
        findOneByOrderLineId: vi.fn(async () => ({ id: '2' })),
    };
    return { visibility, orderService };
}

describe('scoped core order lists', () => {
    it('orders returns only the visible orders', async () => {
        const { visibility, orderService } = deps();
        await new ScopedOrdersResolver(visibility as never, orderService as never).orders(
            ctx(false),
            { options: { take: 5 } },
            [],
        );
        expect(visibility.findVisible).toHaveBeenCalledWith(
            expect.anything(),
            { take: 5 },
            undefined,
            undefined,
            undefined,
            [],
        );
        expect(orderService.findAll).not.toHaveBeenCalled();
    });

    it('orders is unscoped for a superadmin', async () => {
        const { visibility, orderService } = deps();
        await new ScopedOrdersResolver(visibility as never, orderService as never).orders(
            ctx(true),
            {},
            [],
        );
        expect(orderService.findAll).toHaveBeenCalled();
        expect(visibility.findVisible).not.toHaveBeenCalled();
    });

    it('Customer.orders filters the visible orders by that customer', async () => {
        const { visibility, orderService } = deps();
        await new ScopedCustomerOrdersResolver(visibility as never, orderService as never).orders(
            ctx(false),
            { id: 7 } as never,
            {},
            [],
        );
        expect(visibility.findVisible).toHaveBeenCalledWith(
            expect.anything(),
            undefined,
            undefined,
            '7',
            undefined,
            [],
        );
    });

    it('OrderLine.order of a foreign order is not found, a visible one is returned', async () => {
        const foreign = deps();
        await expect(
            new ScopedOrderLineOrderResolver(
                foreign.visibility as never,
                foreign.orderService as never,
            ).order(ctx(false), { id: 'l2' } as never, []),
        ).rejects.toBeInstanceOf(EntityNotFoundError);
        const own = deps(['2']);
        await expect(
            new ScopedOrderLineOrderResolver(
                own.visibility as never,
                own.orderService as never,
            ).order(ctx(false), { id: 'l2' } as never, []),
        ).resolves.toEqual({ id: '2' });
    });

    it('a stock movement order line of a foreign order is not found, an own one is returned', async () => {
        const targets = { owners: async () => new Map([['l2', ['2']]]) };
        const line = { orderLine: { id: 'l2' } } as never;
        await expect(
            new ScopedAllocationOrderLineResolver(
                deps().visibility as never,
                targets as never,
            ).orderLine(ctx(false), line),
        ).rejects.toBeInstanceOf(EntityNotFoundError);
        await expect(
            new ScopedAllocationOrderLineResolver(
                deps(['2']).visibility as never,
                targets as never,
            ).orderLine(ctx(false), line),
        ).resolves.toEqual({ id: 'l2' });
    });
});
