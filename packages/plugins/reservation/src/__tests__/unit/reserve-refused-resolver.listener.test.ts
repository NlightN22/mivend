import { describe, expect, it, vi } from 'vitest';
import { RequestContext } from '@vendure/core';

import { OrderReservedEvent } from '../../reservation.events';
import { ReserveRefusedResolverListener } from '../../reserve-refused-resolver.listener';

type Handler = (event: OrderReservedEvent) => Promise<void>;

describe('ReserveRefusedResolverListener', () => {
    it('resolves the open refusal notification of the order once it is reserved', async () => {
        let handler: Handler | undefined;
        const eventBus = {
            ofType: () => ({
                subscribe: (h: Handler) => {
                    handler = h;
                    return { unsubscribe: vi.fn() };
                },
            }),
        };
        const resolveBySource = vi.fn(async () => []);
        const ctx = {} as RequestContext;
        new ReserveRefusedResolverListener(
            eventBus as never,
            { create: async () => ctx } as never,
            { resolveBySource } as never,
        ).onApplicationBootstrap();

        await handler?.(new OrderReservedEvent(ctx, '5', '1000-5'));

        expect(resolveBySource).toHaveBeenCalledWith(
            ctx,
            { sourceType: 'reservation-refused', sourceId: '1000-5' },
            'reserved',
        );
    });
});
