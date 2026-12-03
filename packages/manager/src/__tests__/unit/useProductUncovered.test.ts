// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick } from 'vue';
import { mount } from '@vue/test-utils';

const fetchUncoveredCustomers = vi.fn();
const fetchControlSummary = vi.fn();
const toQuery = vi.fn();
vi.mock('../../api/territoryProductControl', () => ({
    fetchUncoveredCustomers: (...a: unknown[]) => fetchUncoveredCustomers(...a),
    fetchControlSummary: () => fetchControlSummary(),
}));
vi.mock('../../composables/useUrlSyncedState', () => ({
    useUrlSyncedState: () => ({ fromQuery: () => undefined, toQuery }),
}));

import { useProductUncovered } from '../../composables/useProductUncovered';

const flush = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(500);
};

function setup(): ReturnType<typeof useProductUncovered> {
    let state!: ReturnType<typeof useProductUncovered>;
    mount(
        defineComponent({
            setup() {
                state = useProductUncovered();
                return () => null;
            },
        }),
    );
    return state;
}

describe('useProductUncovered', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        toQuery.mockReset();
        fetchUncoveredCustomers.mockReset().mockResolvedValue({ items: [], totalItems: 42 });
        fetchControlSummary.mockReset().mockResolvedValue({ uncoveredPairs: 3 });
    });
    afterEach(() => vi.useRealTimers());

    it('loads the cards and the first page, sorted by the uncovered count, on mount', async () => {
        const state = setup();
        await flush();
        expect(state.summary.value).toEqual({ uncoveredPairs: 3 });
        expect(fetchUncoveredCustomers).toHaveBeenCalledWith(
            expect.objectContaining({ sort: { uncovered: 'DESC' }, skip: 0, take: 10 }),
        );
        expect(state.totalItems.value).toBe(42);
    });

    it('pages on the server by skip and returns to page 1 when the sort or filters change', async () => {
        const state = setup();
        await flush();
        state.page.value = 3;
        await flush();
        expect(fetchUncoveredCustomers).toHaveBeenLastCalledWith(
            expect.objectContaining({ skip: 20 }),
        );
        state.sort.value = { field: 'name', dir: 'ASC' };
        await flush();
        expect(state.page.value).toBe(1);
        expect(fetchUncoveredCustomers).toHaveBeenLastCalledWith(
            expect.objectContaining({ sort: { name: 'ASC' }, skip: 0 }),
        );
    });

    it('sends a search only from the minimum length and keeps the page out of the saved state', async () => {
        const state = setup();
        await flush();
        state.filters.value = { search: 'ab', conditions: [] };
        await flush();
        expect(fetchUncoveredCustomers).toHaveBeenLastCalledWith(
            expect.objectContaining({ search: undefined }),
        );
        state.filters.value = { search: 'abc', conditions: [] };
        await flush();
        expect(fetchUncoveredCustomers).toHaveBeenLastCalledWith(
            expect.objectContaining({ search: 'abc' }),
        );
        expect(toQuery).toHaveBeenLastCalledWith(
            expect.objectContaining({ search: 'abc', sortField: 'uncovered' }),
            state.page,
        );
        await nextTick();
    });

    it('marks the list failed when the server answers an error', async () => {
        fetchUncoveredCustomers.mockRejectedValue(new Error('boom'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const state = setup();
        await flush();
        expect(state.failed.value).toBe(true);
        expect(state.items.value).toEqual([]);
    });
});
