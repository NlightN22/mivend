import { describe, expect, it, vi } from 'vitest';
import type { Order, RequestContext } from '@vendure/core';

import { SecuredStockService } from '../../secured-stock.service';

describe('secured stock of a branch without a warehouse (#514)', () => {
    it('takes nothing from the default location: reservation would refuse the order', async () => {
        const availability = {
            findBranchStockLocationIds: vi.fn(async () => []),
            resolveStockLocationIds: vi.fn(async () => ['default']),
            getFreeByLocation: vi.fn(),
        };
        const service = new SecuredStockService(
            {} as never,
            availability as never,
            { servicingBranchOf: async () => 'b-1' } as never,
            { get: () => ({ organizationCaps: async () => new Map() }) } as never,
        );

        const snapshot = await service.snapshot(
            {} as RequestContext,
            { lines: [], customFields: {} } as unknown as Order,
            ['v-1'],
        );

        expect(snapshot.free.size).toBe(0);
        expect(availability.resolveStockLocationIds).not.toHaveBeenCalled();
        expect(availability.getFreeByLocation).not.toHaveBeenCalled();
    });
});
