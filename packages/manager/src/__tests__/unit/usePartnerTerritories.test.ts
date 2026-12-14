import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/territories', () => ({ fetchPartnerMemberships: api.fetch }));

import { usePartnerTerritories } from '../../composables/usePartnerTerritories';

const settle = async (): Promise<void> => {
    await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};

describe('usePartnerTerritories', () => {
    beforeEach(() => {
        api.fetch.mockReset();
    });

    it('asks for the first few territories of the partner', async () => {
        api.fetch.mockResolvedValue({
            totalItems: 7,
            items: [{ id: '1', territoryId: '3', territoryName: 'North', kind: 'primary' }],
        });
        const state = usePartnerTerritories(ref('9'), 5);
        void state.reload();
        await settle();
        expect(api.fetch).toHaveBeenCalledWith('9', 5);
        expect(state.totalItems.value).toBe(7);
        expect(state.failed.value).toBe(false);
    });

    it('reports a failed read instead of an empty list', async () => {
        api.fetch.mockRejectedValue(new Error('boom'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const state = usePartnerTerritories(ref('9'), 5);
        await state.reload();
        expect(state.failed.value).toBe(true);
    });
});
