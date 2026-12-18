// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router';

import { counterpartyCardRoutes } from '../../router/counterpartyCardRoutes';
import { isMissingPermission } from '../../router/permissions';
import { counterpartyCrumbs } from '../../utils/counterpartyCrumbs';
import { i18n } from '../../i18n';

const rights = new Set<string>();
const fetchCustomerById = vi.fn();

vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (name: string) => rights.has(name) }),
}));
vi.mock('../../api/customers', () => ({
    fetchCustomerById: (id: string) => fetchCustomerById(id),
    fetchCreditForCounterparty: vi.fn().mockResolvedValue(null),
    fetchCustomerIdForCounterparty: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../api/orders', () => ({
    fetchManagerOptions: vi.fn().mockResolvedValue([]),
    fetchBranchOptions: vi.fn().mockResolvedValue([]),
}));
vi.mock('../../api/proforma-invoices', () => ({
    fetchOutstandingBalance: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../api/counterpartyTeam', () => ({
    fetchCounterpartyTeam: vi.fn().mockResolvedValue([]),
}));

// The ui-kit barrel costs seconds to load and the card uses three plain components of it.
vi.mock('@mivend/ui-kit', () => {
    const plain = {
        render() {
            return null;
        },
    };
    return { MvPanel: plain, MvStatusBadge: plain, MvSkeleton: plain, MvHelpHint: plain };
});
// The tab content pulls in every tab of the card; the address logic needs none of them, so the children are not loaded at all.
const emptyComponent = { default: { render: () => null } };
vi.mock('../../components/customers/CustomerMetricsKpis.vue', () => emptyComponent);
vi.mock('../../components/customers/CustomerInfoRow.vue', () => emptyComponent);
vi.mock('../../components/customers/CustomerTabBar.vue', () => emptyComponent);
vi.mock('../../components/customers/CustomerTabContent.vue', () => emptyComponent);
vi.mock('../../components/customers/CustomerChangeManager.vue', () => emptyComponent);
vi.mock('../../components/erp-documents/ErpDocumentsLink.vue', () => emptyComponent);
vi.mock('../../components/partners/CreatePartnerLink.vue', () => emptyComponent);
vi.mock('../../components/acting/ActAsCustomerButton.vue', () => emptyComponent);

const counterparty = (partnerId: string | null): Record<string, unknown> => ({
    id: '5',
    shortName: 'customer-123',
    isActive: true,
    tradingPoints: [],
    currentPartner: partnerId ? { id: partnerId, name: 'partner-a' } : { id: null, name: null },
});

async function open(url: string): Promise<{ router: Router; wrapper: VueWrapper }> {
    const blank = { render: () => null };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            // Relative records, as under the layout route of the application.
            { path: '/', component: RouterView, children: counterpartyCardRoutes },
            { path: '/partners', component: blank },
            { path: '/partners/:id', component: blank },
            { path: '/customers', component: blank },
        ],
    });
    await router.push(url);
    const wrapper = mount(defineComponent({ render: () => h(RouterView) }), {
        global: { plugins: [router, i18n] },
    });
    await vi.dynamicImportSettled();
    await flushPromises();
    return { router, wrapper };
}

const links = (wrapper: VueWrapper): (string | undefined)[] =>
    wrapper.findAll('[data-testid="counterparty-crumbs"] a').map(a => a.attributes('href'));

beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
    rights.clear();
    rights.add('ReadPartners');
    fetchCustomerById.mockReset().mockResolvedValue(counterparty('3'));
});

describe('counterparty card address', () => {
    it('moves the old address under the partner, keeping the query, without a second load', async () => {
        const { router, wrapper } = await open('/customers/5?tab=contracts&contracts.page=2');
        expect(router.currentRoute.value.fullPath).toBe(
            '/partners/3/counterparties/5?tab=contracts&contracts.page=2',
        );
        expect(fetchCustomerById).toHaveBeenCalledTimes(1);
        expect(links(wrapper)).toEqual(['/partners', '/partners/3']);
    });

    it('corrects a partner that does not own the counterparty', async () => {
        const { router } = await open('/partners/9/counterparties/5?tab=team');
        expect(router.currentRoute.value.fullPath).toBe('/partners/3/counterparties/5?tab=team');
    });

    it('keeps the standalone card when the counterparty has no partner', async () => {
        fetchCustomerById.mockResolvedValue(counterparty(null));
        const { router, wrapper } = await open('/customers/5');
        expect(router.currentRoute.value.fullPath).toBe('/customers/5');
        expect(links(wrapper)).toEqual(['/partners']);
    });

    it('sends a viewer without the partner right to the standalone card', async () => {
        rights.clear();
        const { router } = await open('/partners/3/counterparties/5?tab=orders');
        expect(router.currentRoute.value.fullPath).toBe('/customers/5?tab=orders');
    });

    it('does not move a counterparty the server hides', async () => {
        fetchCustomerById.mockResolvedValue(null);
        const { router, wrapper } = await open('/partners/3/counterparties/5');
        expect(router.currentRoute.value.fullPath).toBe('/partners/3/counterparties/5');
        expect(wrapper.text()).toContain(i18n.global.t('customers.detail.notFound'));
    });

    it('does not pull the viewer back after they left during the load', async () => {
        let answer!: (value: unknown) => void;
        fetchCustomerById.mockReturnValue(new Promise(resolve => (answer = resolve)));
        const { router } = await open('/customers/5');
        await router.push('/partners');
        answer(counterparty('3'));
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe('/partners');
    });

    it('does not guard the nested card by the partner right, so the fallback stays reachable', () => {
        const none = { hasPermission: () => false };
        for (const route of counterpartyCardRoutes)
            expect(isMissingPermission(route.meta ?? {}, none)).toBe(false);
    });
});

describe('counterparty breadcrumbs', () => {
    it.each(['ru', 'en'] as const)('lead to the partner or to the list (%s)', locale => {
        i18n.global.locale.value = locale;
        const t = (key: string): string => i18n.global.t(key);
        const self = { id: '5', name: 'customer-123' };
        expect(counterpartyCrumbs(t, { id: '3', name: 'partner-a' }, self, 'contracts')).toEqual([
            { label: t('partners.page.breadcrumb'), to: '/partners' },
            { label: 'partner-a', to: '/partners/3' },
            { label: 'customer-123', to: '/partners/3/counterparties/5?tab=contracts' },
        ]);
        expect(counterpartyCrumbs(t, null, self, undefined, '/customers')).toEqual([
            { label: t('customers.detail.breadcrumb'), to: '/customers' },
            { label: 'customer-123', to: undefined },
        ]);
    });
});
