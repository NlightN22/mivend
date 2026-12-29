import { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ReservationResolver } from '../../reservation.resolver';

const ctx = {} as RequestContext;

function build(findVisibleOrder: () => Promise<unknown>) {
    const release = vi.fn(async () => 1);
    const resolver = new ReservationResolver(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        { findVisibleOrder } as never,
        { release } as never,
        {} as never,
    );
    return { resolver, release };
}

describe('release of an order reservation', () => {
    it('releases nothing for an order outside the caller scope', async () => {
        const { resolver, release } = build(async () => {
            throw new Error('Order not found');
        });
        await expect(resolver.releaseOrderReservation(ctx, { orderId: '9' })).rejects.toThrow(
            'Order not found',
        );
        expect(release).not.toHaveBeenCalled();
    });

    it('releases a visible order', async () => {
        const { resolver, release } = build(async () => ({}));
        await expect(resolver.releaseOrderReservation(ctx, { orderId: '9' })).resolves.toBe(1);
        expect(release).toHaveBeenCalledWith(ctx, '9');
    });
});
