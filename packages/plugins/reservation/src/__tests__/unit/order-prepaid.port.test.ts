import { describe, expect, it } from 'vitest';

import { OrderPrepaidPortRegistry } from '../../order-prepaid.port';

const ctx = {} as never;

describe('OrderPrepaidPortRegistry', () => {
    it('treats an order as not prepaid while no port is registered', async () => {
        expect(await new OrderPrepaidPortRegistry().isPrepaid(ctx, '1')).toBe(false);
    });

    it('asks the registered port', async () => {
        const registry = new OrderPrepaidPortRegistry();
        registry.register({ isPrepaid: async (_c, id) => id === '1' });
        expect(await registry.isPrepaid(ctx, '1')).toBe(true);
        expect(await registry.isPrepaid(ctx, '2')).toBe(false);
    });
});
