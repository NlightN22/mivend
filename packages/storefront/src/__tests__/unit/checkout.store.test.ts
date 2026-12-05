import { describe, it, expect, vi, beforeEach, MockedFunction } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('../../api/client', () => ({ shopApi: vi.fn() }));

import { shopApi } from '../../api/client';
import { useCheckoutStore } from '../../stores/checkout';
type EligibleResult = MockedFunction<typeof shopApi>;

const eligible = (...codes: string[]): EligibleResult =>
    vi.mocked(shopApi).mockResolvedValueOnce({
        eligibleShippingMethods: codes.map((code, i) => ({ id: String(i), code })),
    } as never);

beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(shopApi).mockReset();
});

describe('checkout store delivery methods', () => {
    it('offers only the delivery types the server reports as eligible', async () => {
        eligible('pickup');
        const store = useCheckoutStore();
        await store.loadDeliveryMethods();
        expect(store.availableDeliveries).toEqual(['pickup']);
        expect(store.selectedDelivery).toBe('pickup');
        expect(store.deliveryBlocker).toBeNull();
    });

    it('does not block courier without a preferred trading point: the server holds the order', async () => {
        eligible('pickup', 'freight-delivery');
        const store = useCheckoutStore();
        await store.loadDeliveryMethods();
        expect(store.selectedDelivery).toBe('courier');
        expect(store.deliveryBlocker).toBeNull();
    });

    it('reports an unavailable selection instead of switching silently', async () => {
        eligible('pickup');
        const store = useCheckoutStore();
        await store.loadDeliveryMethods();
        store.setDelivery('courier');
        expect(store.deliveryBlocker).toMatch(/not available/);
    });
});
