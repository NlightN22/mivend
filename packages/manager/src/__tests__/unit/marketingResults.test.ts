// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';

const api = vi.hoisted(() => ({ fetchMarketingResults: vi.fn() }));
vi.mock('../../api/marketingResults', () => api);

import MarketingResultsSection from '../../components/marketing/MarketingResultsSection.vue';

const answer = {
    state: 'ok',
    periodFrom: '2026-03-01T00:00:00.000Z',
    periodTo: '2026-03-31T00:00:00.000Z',
    previousFrom: '2026-01-29T00:00:00.000Z',
    previousTo: '2026-02-28T00:00:00.000Z',
    allProducts: false,
    allCustomers: false,
    lines: [{ currency: 'RUB', sales: '900.00', previousSales: '600.00', discountCost: '100.00' }],
    targetSales: null,
    targetCurrency: 'RUB',
};

async function open(permissions = ['ReadAnalytics']): Promise<VueWrapper> {
    useAuthStore().$patch({
        administrator: { id: '1', user: { roles: [{ permissions }] } } as never,
    });
    const wrapper = mount(MarketingResultsSection, {
        props: { activityId: '5' },
        global: { plugins: [i18n] },
    });
    await flushPromises();
    return wrapper;
}

beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    setLocale('en');
});

describe('MarketingResultsSection', () => {
    it('shows the sales of both periods, the change and the estimated cost', async () => {
        api.fetchMarketingResults.mockResolvedValue(answer);
        const wrapper = await open();

        expect(wrapper.text()).toContain('900.00');
        expect(wrapper.text()).toContain('600.00');
        expect(wrapper.text()).toContain('+50%');
        expect(wrapper.text()).toContain('100.00');
        expect(wrapper.find('[data-filled="true"]').exists()).toBe(true);
    });

    it('shows the share of the target only for the currency the target is in', async () => {
        api.fetchMarketingResults.mockResolvedValue({ ...answer, targetSales: '3000.00' });
        const wrapper = await open();
        expect(wrapper.text()).toContain('3,000.00');
        expect(wrapper.text()).toContain('30%');

        api.fetchMarketingResults.mockResolvedValue({
            ...answer,
            targetSales: '3000.00',
            targetCurrency: 'USD',
        });
        expect((await open()).text()).not.toContain('Target for the whole period');
    });

    it('says unavailable, never zero, when there is no figure', async () => {
        api.fetchMarketingResults.mockResolvedValue({ ...answer, state: 'unavailable', lines: [] });
        const wrapper = await open();

        expect(wrapper.text()).toContain('Sales figures are unavailable');
        expect(wrapper.text()).not.toContain('0.00');
    });

    it('asks nothing without the analytics right', async () => {
        const wrapper = await open([]);

        expect(wrapper.text()).toContain('need access to analytics');
        expect(api.fetchMarketingResults).not.toHaveBeenCalled();
    });
});
