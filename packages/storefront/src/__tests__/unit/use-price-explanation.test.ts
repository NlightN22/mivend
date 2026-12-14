import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ shopApi: vi.fn() }));
vi.mock('../../api/client', () => ({ shopApi: api.shopApi }));

import { usePriceExplanation } from '../../pages/orders/usePriceExplanation';

describe('usePriceExplanation', () => {
    beforeEach(() => {
        api.shopApi.mockReset();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('asks once for the line and keeps the answer', async () => {
        api.shopApi.mockResolvedValue({ priceExplanation: { kind: 'special-terms' } });
        const state = usePriceExplanation(() => ({ orderLineId: '7' }));
        await state.load();
        await state.load();
        expect(api.shopApi).toHaveBeenCalledTimes(1);
        expect(api.shopApi.mock.calls[0][1]).toEqual({ orderLineId: '7' });
        expect(state.explanation.value).toEqual({ kind: 'special-terms' });
        expect(state.failed.value).toBe(false);
    });

    it('treats no explanation as null, not as a failure', async () => {
        api.shopApi.mockResolvedValue({ priceExplanation: null });
        const state = usePriceExplanation(() => ({ orderLineId: '7' }));
        await state.load();
        expect(state.explanation.value).toBeNull();
        expect(state.failed.value).toBe(false);
    });

    it('marks a failed request and asks again on the next open', async () => {
        api.shopApi.mockRejectedValueOnce(new Error('network'));
        api.shopApi.mockResolvedValueOnce({ priceExplanation: null });
        const state = usePriceExplanation(() => ({ orderLineId: '7' }));
        await state.load();
        expect(state.failed.value).toBe(true);
        expect(state.loading.value).toBe(false);
        await state.load();
        expect(api.shopApi).toHaveBeenCalledTimes(2);
        expect(state.failed.value).toBe(false);
    });
});
