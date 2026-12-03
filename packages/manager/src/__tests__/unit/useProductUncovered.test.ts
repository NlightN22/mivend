// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick } from 'vue';
import { mount } from '@vue/test-utils';

const fetchUncoveredCustomers = vi.fn();
const fetchControlSummary = vi.fn();
vi.mock('../../api/territoryProductControl', () => ({
    fetchUncoveredCustomers: (...a: unknown[]) => fetchUncoveredCustomers(...a),
    fetchControlSummary: () => fetchControlSummary(),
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
        fetchUncoveredCustomers.mockReset().mockResolvedValue({ items: [], totalItems: 42 });
        fetchControlSummary.mockReset().mockResolvedValue({ uncoveredPairs: 3 });
    });
    afterEach(() => vi.useRealTimers());

    it('loads the cards and the first page on mount', async () => {
        const state = setup();
        await flush();
        expect(state.summary.value).toEqual({ uncoveredPairs: 3 });
        expect(fetchUncoveredCustomers).toHaveBeenCalledWith({ search: '', skip: 0, take: 10 });
        expect(state.totalItems.value).toBe(42);
    });

    it('pages on the server by skip and does not search a too short term', async () => {
        const state = setup();
        await flush();
        state.page.value = 3;
        await flush();
        expect(fetchUncoveredCustomers).toHaveBeenLastCalledWith({
            search: '',
            skip: 20,
            take: 10,
        });
        fetchUncoveredCustomers.mockClear();
        state.search.value = 'ab';
        await flush();
        expect(fetchUncoveredCustomers).not.toHaveBeenCalled();
        state.search.value = 'abc';
        await flush();
        expect(fetchUncoveredCustomers).toHaveBeenLastCalledWith({
            search: 'abc',
            skip: 0,
            take: 10,
        });
        await nextTick();
        expect(state.page.value).toBe(1);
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
