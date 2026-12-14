// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createPinia } from 'pinia';
import PrimeVue from 'primevue/config';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ list: vi.fn(), counts: vi.fn(), facets: vi.fn() }));
vi.mock('../../api/marketingList', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/marketingList')>()),
    fetchMarketingList: api.list,
    fetchMarketingCounts: api.counts,
}));
vi.mock('../../api/discounts', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/discounts')>()),
    fetchFacets: api.facets,
}));
const views = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/tableViews', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/tableViews')>()),
    fetchTableViews: views.fetch,
}));

import MarketingActivitiesPage from '../../pages/marketing/MarketingActivitiesPage.vue';

const item = {
    id: '2',
    number: '2000002',
    createdAt: '2026-12-01T10:00:00.000Z',
    title: 'Clearance of group B',
    goal: 'Clear the stock',
    budget: 500000,
    kind: 'discount',
    status: 'expiring-soon',
    periodFrom: '2026-12-01T00:00:00.000Z',
    periodTo: '2027-02-28T00:00:00.000Z',
    scope: 'customers',
    percent: 12,
    productGroup: 'group-b',
};

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal(
        'ResizeObserver',
        class {
            observe(): void {}
            unobserve(): void {}
            disconnect(): void {}
        },
    );
    setLocale('en');
    window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    views.fetch.mockResolvedValue([]);
    api.list.mockResolvedValue({ items: [item], totalItems: 1 });
    api.counts.mockResolvedValue({
        all: 4,
        active: 1,
        'expiring-soon': 1,
        pending: 1,
        rejected: 1,
    });
    api.facets.mockResolvedValue([
        { code: 'brand', name: 'Brand', values: [{ code: 'group-b', name: 'Group B' }] },
    ]);
});

describe('MarketingActivitiesPage', () => {
    it('lists the activities with the counted status chips and asks the server for the first page', async () => {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/', component: MarketingActivitiesPage }],
        });
        await router.push('/');
        await router.isReady();
        const wrapper = mount(MarketingActivitiesPage, {
            global: { plugins: [i18n, router, createPinia(), PrimeVue] },
        });
        await flushPromises();
        const text = wrapper.text();
        expect(text).toContain('Clearance of group B');
        expect(text).toContain('Group B');
        expect(text).toContain('12%');
        expect(text).toContain('Budget');
        expect(text).toContain('5,000');
        expect(text).toContain('Ending soon');
        expect(api.list).toHaveBeenCalled();
        const [filters, page, pageSize] = api.list.mock.calls[0];
        expect([filters.view, page, pageSize]).toEqual(['all', 1, 10]);
        expect(api.counts).toHaveBeenCalled();
    });
});
