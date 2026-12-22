// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { conditionsFromQuery } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { DISCOUNTS_FILTER_COLUMNS } from '../../api/discountsFilter';
import { MARKETING_FILTER_COLUMNS } from '../../api/marketingList';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';

const api = vi.hoisted(() => ({ admin: vi.fn() }));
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
    benefitType: 'additional-discount',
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

function answer(
    terms: unknown[],
    activities: unknown[],
    totals: { terms?: number; activities?: number } = {},
): void {
    api.admin.mockImplementation(async (doc: string) =>
        doc === 'registry'
            ? {
                  discountRegistryPage: {
                      items: terms,
                      totalItems: totals.terms ?? terms.length,
                  },
              }
            : {
                  marketingActivityPage: {
                      items: activities,
                      totalItems: totals.activities ?? activities.length,
                  },
              },
    );
}

async function mountBlock(permissions: string[]) {
    const pinia = createPinia();
    setActivePinia(pinia);
    (useAuthStore() as unknown as { administrator: unknown }).administrator = {
        user: { roles: [{ permissions }] },
    };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/:p(.*)*', component: { template: '<i />' } },
            {
                name: 'special-terms-new',
                path: '/commercial-terms/special-terms/new',
                component: { template: '<i />' },
            },
        ],
    });
    const wrapper = mount(PartnerTerms, {
        props: { partnerId: '7', partnerName: 'Partner 7' },
        global: { plugins: [i18n, pinia, router] },
    });
    await flushPromises();
    return { wrapper, router };
}

describe('partner card special terms block', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setLocale('en');
    });

    it('asks both registries for this partner with a bounded page and lists the answers', async () => {
        answer([term], [activity]);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.get('[data-testid=partner-terms-active]').text()).toContain('2%');
        expect(wrapper.get('[data-testid=partner-terms-active]').text()).toContain('COM-1');
        expect(wrapper.find('a[href="/commercial-terms/special-terms/9"]').exists()).toBe(true);
        expect(wrapper.find('a[href="/commercial-terms/marketing/4"]').exists()).toBe(true);
        const options = (doc: string) => api.admin.mock.calls.find(c => c[0] === doc)?.[1].options;
        expect(options('registry')).toMatchObject({
            take: 10,
            filter: { partner: { in: ['7'] }, status: { in: ['active', 'expiring-soon'] } },
        });
        expect(options('marketing')).toMatchObject({
            take: 10,
            filter: {
                partner: { in: ['7'] },
                status: { in: ['active', 'expiring-soon', 'pending'] },
            },
        });
        expect(api.admin).toHaveBeenCalledTimes(2);
    });

    it('takes the counts from the server totals and offers the rest in the registries', async () => {
        answer([term], [activity], { terms: 25, activities: 150 });
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.get('[data-testid=partner-terms-counter-terms]').text()).toContain('25');
        expect(wrapper.get('[data-testid=partner-terms-counter-marketing]').text()).toContain(
            '150',
        );
        expect(wrapper.find('[data-testid=partner-terms-more]').exists()).toBe(true);
        expect(wrapper.find('[data-testid=partner-marketing-more]').exists()).toBe(true);
    });

    it.each([
        ['terms', 'filters', DISCOUNTS_FILTER_COLUMNS, ['active', 'expiring-soon']],
        ['marketing', 'mfilters', MARKETING_FILTER_COLUMNS, ['active', 'expiring-soon', 'pending']],
    ])(
        'links the %s counter to its registry with the same filter',
        async (kind, param, columns, statuses) => {
            answer([term], [activity]);
            const { wrapper } = await mountBlock(['ReadCatalog']);
            const href = wrapper
                .get(`[data-testid=partner-terms-counter-${kind}]`)
                .attributes('href')!;
            const raw = new URLSearchParams(href.split('?')[1]).get(param)!;
            expect(toVendureFilter(conditionsFromQuery(raw, columns), columns)).toEqual({
                partner: { in: ['7'] },
                status: { in: statuses },
            });
        },
    );

    it('opens the request form for this partner', async () => {
        answer([], []);
        const { wrapper, router } = await mountBlock([
            'ReadCatalog',
            'RequestDiscountGrantApproval',
        ]);
        await wrapper.get('[data-testid=partner-terms-create]').trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.path).toBe('/commercial-terms/special-terms/new');
        expect(router.currentRoute.value.query).toEqual({ partner: '7' });
    });

    it('shows both empty states', async () => {
        answer([], []);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.find('[data-testid=partner-terms-empty]').exists()).toBe(true);
        expect(wrapper.find('[data-testid=partner-marketing-empty]').exists()).toBe(true);
    });

    it('shows the retry state when a query fails', async () => {
        api.admin.mockRejectedValue(new Error('boom'));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        expect(wrapper.text()).toContain('The special terms could not load');
        warn.mockRestore();
    });

    it('disables the create button with a reason without the right', async () => {
        answer([], []);
        const { wrapper } = await mountBlock(['ReadCatalog']);
        const button = wrapper.get('[data-testid=partner-terms-create]');
        expect(button.attributes('disabled')).toBeDefined();
        expect(wrapper.get('[data-testid=permission-blocked]').attributes('title')).toContain(
            'No right',
        );
    });
});
