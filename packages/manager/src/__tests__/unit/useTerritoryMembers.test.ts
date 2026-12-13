import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/territories', () => ({ fetchTerritoryMembers: api.fetch }));

import { useTerritoryMembers } from '../../composables/useTerritoryMembers';

const row = (id: string, partnerName: string): object => ({
    id,
    partnerId: `p${id}`,
    partnerNumber: `10${id}`,
    partnerName,
    kind: 'primary',
    validFrom: '2026-01-01',
    validTo: null,
    visibleCounterpartyCount: 2,
    hiddenCounterpartyCount: 1,
    counterparties: [],
});

const settle = async (): Promise<void> => {
    await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};

describe('useTerritoryMembers', () => {
    beforeEach(() => {
        api.fetch.mockReset();
    });

    it('loads the partner members of the territory and keeps the masked rows', async () => {
        api.fetch.mockResolvedValue({
            totalItems: 2,
            items: [row('1', 'Alpha'), { ...row('2', 'x'), partnerName: null }],
        });
        const state = useTerritoryMembers(ref('5'));
        state.reload();
        await settle();
        expect(api.fetch).toHaveBeenCalledWith('5', {
            take: 10,
            skip: 0,
            includeClosed: false,
            search: undefined,
        });
        expect(state.items.value.map(i => i.partnerName)).toEqual(['Alpha', null]);
        expect(state.totalItems.value).toBe(2);
    });

    it('sends the search, returns to the first page and drops the selection', async () => {
        api.fetch.mockResolvedValue({ totalItems: 0, items: [] });
        const state = useTerritoryMembers(ref('5'));
        state.reload();
        await settle();
        state.page.value = 3;
        await settle();
        state.selected.value = new Set(['1']);
        state.search.value = '  7700001 ';
        await settle();
        expect(state.page.value).toBe(1);
        expect(state.selected.value.size).toBe(0);
        expect(api.fetch.mock.calls.at(-1)?.[1]).toMatchObject({
            search: '7700001',
            skip: 0,
        });
    });

    it('marks the list failed when the read fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        api.fetch.mockRejectedValue(new Error('boom'));
        const state = useTerritoryMembers(ref('5'));
        state.reload();
        await settle();
        expect(state.failed.value).toBe(true);
        expect(state.items.value).toEqual([]);
    });
});
