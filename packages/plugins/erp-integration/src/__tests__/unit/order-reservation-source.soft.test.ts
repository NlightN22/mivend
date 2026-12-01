import { describe, expect, it, vi } from 'vitest';

import { OrderReservationSource } from '../../order-reservation-source';

const soft = { status: 'soft', quantity: 3, stockLocationId: '1', expiresAt: new Date(0) };

describe('OrderReservationSource and soft holds', () => {
    it('ignores a soft row: the order falls back to the default deadline and branch warehouse', async () => {
        const connection = {
            getRepository: () => ({
                query: vi.fn(async () => [{ id: '1', warehouseErpId: 'wh-a' }]),
            }),
        };
        const source = new OrderReservationSource(
            connection as never,
            { findForOrder: async () => [soft] } as never,
            { findBranchStockLocationIds: async () => ['1'] } as never,
            { defaultReservationDays: () => 3 } as never,
        );
        const before = Date.now();
        const facts = await source.load(
            {} as never,
            {
                id: 1,
                customFields: { branchId: 'branch-a' },
            } as never,
        );
        expect(facts.warehouseId).toBe('wh-a');
        expect(facts.reserveUntil.getTime()).toBeGreaterThanOrEqual(before + 3 * 24 * 3600 * 1000);
    });
});
