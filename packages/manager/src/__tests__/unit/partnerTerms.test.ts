// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { conditionsFromQuery } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { DISCOUNTS_FILTER_COLUMNS } from '../../api/discountsFilter';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';

const api = vi.hoisted(() => ({ scope: vi.fn(), admin: vi.fn() }));
vi.mock('../../api/partners', () => ({ fetchPartnerCounterparties: api.scope }));
vi.mock('../../api/client', () => ({ adminApi: api.admin }));
vi.mock('../../api/generated/graphql', async importOriginal => ({
    ...(await importOriginal<object>()),
    DiscountRegistryPageDocument: 'registry',
    MarketingActivityPageDocument: 'marketing',
}));

import PartnerTerms from '../../components/partners/PartnerTerms.vue';

const term = {
    id: '9',
    number: '100',
    title: 'Extra discount',
    percent: 2,
    facetValueCode: 'brand-a',
    validTo: '2027-01-31T00:00:00Z',
    commitmentNumber: 'COM-1',
};
const activity = {
    id: '4',
    title: 'Spring promotion',
    status: 'pending',
    periodFrom: '2027-03-01T00:00:00Z',
    periodTo: '2027-03-31T00:00:00Z',
    counterpartyIds: ['1'],
};
const other = { ...activity, id: '5', title: 'Foreign', counterpartyIds: ['77'] };

function answer(
    terms: unknown[],
    activities: unknown[],
    activitiesTotal = activities.length,
): void {
    api.admin.mockImplementation(async (doc: string) =>
        doc === 'registry'
            ? { discountRegistryPage: { items: terms, totalItems: terms.length } }
            : { marketingActivityPage: { items: activities, totalItems: activitiesTotal } },
    );
}

async function mountBlock(
    permissions: string[],
    extraRoutes: { name: string; path: string }[] = [],
) {
    const pinia = createPinia();
    setActivePinia(pinia);
    (useAuthStore() as unknown as { administrator: unknown }).administrator = {
        user: { roles: [{ permissions }] },
    };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/:p(.*)*', component: { template: '<i />' } },
            ...extraRoutes.map(r => ({ ...r, component: { template: '<i />' } })),
        ],
    });
    const wrapper = mount(PartnerTerms, {
        props: { partnerId: '7' },
        global: { plugins: [i18n, pinia, router] },
    });
    await flushPromises();
    return { wrapper, router };
}

describe('partner card special terms block', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setLocale('en');
        api.scope.mockResolvedValue({
            items: [{ counterpartyId: '1', name: 'Counterparty 1' }],
            totalItems: 1,
        });
    });

    it('lists the active terms and the partner marketing activities with links', async () => {
        answer([term], [activity, other]);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.get('[data-testid=partner-terms-counter-terms]').text()).toContain('1');
        expect(wrapper.get('[data-testid=partner-terms-counter-marketing]').text()).toContain('1');
        expect(wrapper.get('[data-testid=partner-terms-active]').text()).toContain('2%');
        expect(wrapper.get('[data-testid=partner-terms-active]').text()).toContain('COM-1');
        expect(wrapper.find('a[href="/commercial-terms/special-terms/9"]').exists()).toBe(true);
        expect(wrapper.find('a[href="/commercial-terms/marketing/4"]').exists()).toBe(true);
        expect(wrapper.text()).not.toContain('Foreign');
        const registry = api.admin.mock.calls.find(c => c[0] === 'registry');
        expect(registry?.[1].options.filter.customer).toEqual({ in: ['Counterparty 1'] });
        expect(api.admin).toHaveBeenCalledTimes(2);
    });

    it('links the terms counter to the registry filtered to the partner live terms', async () => {
        answer([term], [activity]);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        const href = wrapper.get('[data-testid=partner-terms-counter-terms]').attributes('href')!;
        const filters = new URLSearchParams(href.split('?')[1]).get('filters')!;
        expect(conditionsFromQuery(filters, DISCOUNTS_FILTER_COLUMNS)).toEqual([
            { columnKey: 'customer', operator: 'in', value: ['Counterparty 1'] },
            { columnKey: 'status', operator: 'in', value: ['active', 'expiring-soon'] },
        ]);
    });

    it('passes the only counterparty to the registry request form', async () => {
        answer([], []);
        const { wrapper, router } = await mountBlock([
            'ReadCatalog',
            'RequestDiscountGrantApproval',
        ]);
        await wrapper.get('[data-testid=partner-terms-create]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ counterparty: '1' });
    });

    it('shows both empty states and asks nothing when the partner has no counterparties', async () => {
        api.scope.mockResolvedValue({ items: [], totalItems: 0 });
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.find('[data-testid=partner-terms-empty]').exists()).toBe(true);
        expect(wrapper.find('[data-testid=partner-marketing-empty]').exists()).toBe(true);
        expect(api.admin).not.toHaveBeenCalled();
    });

    it('marks the activity count partial when the page was cut', async () => {
        answer([], [activity], 150);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.find('[data-testid=partner-terms-partial]').exists()).toBe(true);
    });

    it('shows the retry state when a query fails', async () => {
        api.admin.mockRejectedValue(new Error('boom'));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.text()).toContain('The special terms could not load');
        warn.mockRestore();
    });

    it('hides the create button without the right', async () => {
        answer([], []);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.find('[data-testid=partner-terms-create]').exists()).toBe(false);
    });

    it('falls back to the registry route when the form route is absent', async () => {
        answer([], []);
        const { wrapper, router } = await mountBlock([
            'ReadCatalog',
            'RequestDiscountGrantApproval',
        ]);
        await wrapper.get('[data-testid=partner-terms-create]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/commercial-terms/special-terms');
    });

    it('opens the form route when it exists', async () => {
        answer([], []);
        const { wrapper, router } = await mountBlock(
            ['ReadCatalog', 'RequestDiscountGrantApproval'],
            [{ name: 'special-terms-new', path: '/commercial-terms/special-terms/new' }],
        );
        await wrapper.get('[data-testid=partner-terms-create]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/commercial-terms/special-terms/new');
        expect(router.currentRoute.value.query).toEqual({ partner: '7' });
    });
});
