import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import type { OrderVisibilityService } from '@mivend/plugin-erp-order';

import { ReservationAccessService } from '../../reservation-access.service';

function service(visibleOrder: unknown): {
    svc: ReservationAccessService;
    andWhere: ReturnType<typeof vi.fn>;
} {
    const andWhere = vi.fn(() => ({ getOne: async () => visibleOrder }));
    const visibility = {
        buildVisibleOrdersQuery: async () => ({ alias: 'o', andWhere }),
    } as unknown as OrderVisibilityService;
    return { svc: new ReservationAccessService(visibility), andWhere };
}

const ctx = {} as RequestContext;

describe('ReservationAccessService.findVisibleOrder', () => {
    it('returns an order inside the visible set, filtered by id', async () => {
        const { svc, andWhere } = service({ id: 5 });
        await expect(svc.findVisibleOrder(ctx, 5)).resolves.toEqual({ id: 5 });
        expect(andWhere).toHaveBeenCalledWith('o.id = :orderId', { orderId: 5 });
    });

    it('rejects an order outside the scope or unknown as not found', async () => {
        const { svc } = service(null);
        await expect(svc.findVisibleOrder(ctx, 9)).rejects.toThrow('Order not found');
    });
});
