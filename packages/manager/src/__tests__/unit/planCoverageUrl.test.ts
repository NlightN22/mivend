import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

// route.query stays stale within a flush, as with the real router: the last write wins.
const route = vi.hoisted(() => ({ query: {} as Record<string, unknown> }));
const replace = vi.hoisted(() => vi.fn());
vi.mock('vue-router', () => ({
    useRoute: () => route,
    useRouter: () => ({ replace, push: vi.fn() }),
}));
vi.mock('../../api/planCoverage', async original => ({
    ...(await original<typeof import('../../api/planCoverage')>()),
    fetchPlanCoverage: vi.fn(),
    fetchPlanStates: vi.fn(async () => ({ items: [], totalItems: 0 })),
    fetchOutsideCustomers: vi.fn(async () => ({ items: [], totalItems: 0 })),
}));

import { fetchPlanStates } from '../../api/planCoverage';
import { usePlanCoverage } from '../../composables/usePlanCoverage';

function mount(query: Record<string, unknown>): ReturnType<typeof usePlanCoverage> {
    route.query = query;
    replace.mockClear();
    vi.mocked(fetchPlanStates).mockClear();
    return usePlanCoverage('primary');
}

const written = (): Record<string, unknown> => replace.mock.calls.at(-1)?.[0].query;

describe('plan coverage URL state', () => {
    it('reads the chip and the page from a link', () => {
        const s = mount({ psview: 'outside', pspage: '3' });
        expect([s.view.value, s.states.page.value]).toEqual(['outside', 3]);
    });

    it('keeps the chip in the URL when it changes on a later page', async () => {
        const s = mount({ tab: 'x', pspage: '2' });
        s.view.value = 'outside';
        await nextTick();
        expect(written()).toEqual({ tab: 'x', psview: 'outside' });
        expect(s.states.page.value).toBe(1);
        expect(fetchPlanStates).toHaveBeenCalledTimes(1);
    });

    it('drops the chip together with the search when both are cleared at once', async () => {
        const s = mount({ psview: 'outside', pssearch: 'north' });
        s.states.search.value = '';
        s.view.value = 'all';
        await nextTick();
        expect(written()).toEqual({});
    });
});
