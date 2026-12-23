// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({
    fetchMarketingActivity: vi.fn(),
    createMarketingActivity: vi.fn(),
    fetchFacets: vi.fn(),
    fetchPriceTypeCodes: vi.fn(),
    searchDiscountCounterparties: vi.fn(),
    fetchCounterpartyParties: vi.fn(),
    fetchCounterpartyNames: vi.fn(),
    fetchPartner: vi.fn(),
    fetchPartnerCounterparties: vi.fn(),
}));
const rights = vi.hoisted(() => ({
    hasPermission: vi.fn(),
    administrator: null as { id: string } | null,
}));
vi.mock('../../stores/auth', () => ({ useAuthStore: () => rights }));
vi.mock('../../api/partners', () => ({
    fetchPartner: api.fetchPartner,
    fetchPartnerCounterparties: api.fetchPartnerCounterparties,
}));
vi.mock('../../components/discounts/DiscountGrantCommitmentFields.vue', () => ({
    default: { template: '<div />' },
}));
vi.mock('../../api/marketing', () => ({
    fetchMarketingActivity: api.fetchMarketingActivity,
    createMarketingActivity: api.createMarketingActivity,
}));
vi.mock('../../api/counterpartyParties', () => ({
    fetchCounterpartyParties: api.fetchCounterpartyParties,
}));
vi.mock('../../api/discounts', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/discounts')>()),
    fetchFacets: api.fetchFacets,
    fetchPriceTypeCodes: api.fetchPriceTypeCodes,
    searchDiscountCounterparties: api.searchDiscountCounterparties,
}));

import MarketingActivityForm from '../../components/marketing/MarketingActivityForm.vue';
import MarketingActivityPage from '../../pages/marketing/MarketingActivityPage.vue';

const activity = {
    id: '5',
    uuid: 'u',
    number: '1000000007',
    createdAt: '2026-12-01T10:00:00.000Z',
    title: 'Spring promotion',
    goal: 'Sales growth',
    budget: 1250000,
    kind: 'discount',
    status: 'pending',
    periodFrom: '2026-12-01T00:00:00.000Z',
    periodTo: '2027-02-01T00:00:00.000Z',
    scope: 'customers',
    percent: 7,
    facetCode: 'group',
    productGroup: 'group-a',
    priceTypeCode: 'price-type-wholesale',
    priceTypeCodes: ['price-type-wholesale', 'price-type-retail'],
    counterpartyIds: ['11'],
    justification: 'seasonal',
    publishedToClient: false,
    stoppedAt: null,
    stopReason: null,
    stoppedByName: null,
    createdBy: 'manager-1',
    registryEntryId: '9',
    grantRequestNumber: '1000000006',
    mechanicEntries: [],
    rebateProgram: null,
};

async function mountCard(): Promise<ReturnType<typeof mount>> {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/commercial-terms/marketing/:id', component: MarketingActivityPage }],
    });
    await router.push('/commercial-terms/marketing/5');
    await router.isReady();
    const wrapper = mount(MarketingActivityPage, { global: { plugins: [i18n, router] } });
    await flushPromises();
    return wrapper;
}

beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    rights.hasPermission.mockImplementation((right: string) => right === 'ReadCounterparty');
    window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    setLocale('en');
    api.fetchFacets.mockResolvedValue([
        { code: 'group', name: 'Group', values: [{ code: 'group-a', name: 'Group A' }] },
    ]);
    api.fetchPriceTypeCodes.mockResolvedValue(['price-type-wholesale']);
    api.searchDiscountCounterparties.mockResolvedValue([]);
    api.fetchCounterpartyParties.mockResolvedValue(
        new Map([['11', { name: 'Customer Eleven', partner: { id: '7', name: 'Partner Seven' } }]]),
    );
});

describe('MarketingActivityPage', () => {
    it('links the approval card in Work only when the service has answered', async () => {
        api.fetchMarketingActivity.mockResolvedValue({
            ...activity,
            approvalUrl: 'https://work.example.com/approvals/a1',
        });
        const linked = await mountCard();
        const link = linked.get('[data-testid=marketing-open-in-work]');
        expect(link.attributes('href')).toBe('https://work.example.com/approvals/a1');
        expect(link.text()).toBe('Open in Work');
        api.fetchMarketingActivity.mockResolvedValue({ ...activity, approvalUrl: null });
        const none = await mountCard();
        expect(none.find('[data-testid=marketing-open-in-work]').exists()).toBe(false);
    });

    it('counts the named customers for a viewer who may not see them', async () => {
        rights.hasPermission.mockReturnValue(false);
        api.fetchMarketingActivity.mockResolvedValue(activity);
        const wrapper = await mountCard();
        expect(wrapper.text()).toContain('Named customers: 1');
        expect(wrapper.text()).not.toContain('Customer Eleven');
        expect(api.fetchCounterpartyParties).not.toHaveBeenCalled();
    });

    it('shows the facts, the status, the participants and the link to the registry row', async () => {
        api.fetchMarketingActivity.mockResolvedValue(activity);
        const wrapper = await mountCard();
        const text = wrapper.text();
        expect(text).toContain('Spring promotion');
        expect(text).toContain('Pending approval');
        expect(text).toContain('7%');
        expect(text).toContain('Sales growth');
        expect(text).toContain('12,500');
        expect(text).toContain('price-type-wholesale, price-type-retail');
        expect(text).toContain('Group A');
        expect(text).toContain('Customer Eleven');
        expect(wrapper.find('a[href="/commercial-terms/special-terms/9"]').exists()).toBe(true);
        expect(wrapper.find('a[href="/partners/7"]').text()).toBe('Customer Eleven');
    });

    it('lays the card out in the seven sections, each with its fill state', async () => {
        api.fetchMarketingActivity.mockResolvedValue({ ...activity, budget: null });
        const wrapper = await mountCard();
        const sections = wrapper.findAll('[data-section]');
        expect(sections.map(s => s.attributes('data-section'))).toEqual([
            'main',
            'participants',
            'mechanics',
            'economics',
            'publication',
            'approval',
            'results',
        ]);
        const state = Object.fromEntries(
            sections.map(s => [s.attributes('data-section'), s.attributes('data-filled')]),
        );
        expect(state).toMatchObject({ main: 'true', economics: 'false', results: 'false' });
        expect(wrapper.find('[data-section="economics"]').text()).toContain('No budget set');
        expect(wrapper.find('[data-section="results"]').text()).toContain(
            'need access to analytics',
        );
    });

    it('says all customers for a company-wide activity and shows not found for a missing one', async () => {
        api.fetchMarketingActivity.mockResolvedValue({
            ...activity,
            scope: 'all',
            counterpartyIds: null,
        });
        expect((await mountCard()).text()).toContain('All customers');
        api.fetchMarketingActivity.mockResolvedValue(null);
        expect((await mountCard()).text()).toContain('Activity not found');
    });

    it('shows the retry state when the load fails', async () => {
        api.fetchMarketingActivity.mockRejectedValue(new Error('down'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect((await mountCard()).text()).toContain('Could not load the activity');
    });
});

describe('MarketingActivityForm', () => {
    it('refuses an incomplete form without calling the server', async () => {
        const wrapper = mount(MarketingActivityForm, { global: { plugins: [i18n] } });
        await flushPromises();
        await wrapper.find('form').trigger('submit');
        await flushPromises();
        const text = wrapper.text();
        expect(text).toContain('Check the highlighted fields');
        expect(text).toContain('Enter the name');
        expect(text).toContain('Set the start and end dates');
        expect(wrapper.find('[data-field="title"] .mv-input--error').exists()).toBe(true);
        expect(wrapper.find('[data-field="priceTypeCode"] .mv-multi-select--error').exists()).toBe(
            true,
        );
        expect(api.createMarketingActivity).not.toHaveBeenCalled();
    });

    it('focuses the first field with an error and drops an error once the field changes', async () => {
        const wrapper = mount(MarketingActivityForm, {
            global: { plugins: [i18n] },
            attachTo: document.body,
        });
        await flushPromises();
        await wrapper.find('form').trigger('submit');
        await flushPromises();
        const title = wrapper.find<HTMLInputElement>('[data-field="title"] input');
        expect(document.activeElement).toBe(title.element);
        await title.setValue('Spring');
        expect(wrapper.text()).not.toContain('Enter the name');
        wrapper.unmount();
    });

    it('shows the server refusal and does not report success', async () => {
        api.createMarketingActivity.mockRejectedValue(new Error('The period has already ended'));
        const wrapper = mount(MarketingActivityForm, { global: { plugins: [i18n] } });
        await flushPromises();
        const vm = wrapper.vm as unknown as { $: { setupState: Record<string, object> } };
        Object.assign(vm.$.setupState.form, {
            title: 'T',
            priceTypeCode: 'price-type-wholesale',
            facetCode: 'group',
            facetValueCode: 'group-a',
            percent: '7',
            periodFrom: '2026-12-01',
            periodTo: '2027-01-01',
            justification: 'why',
            goal: ' Sales growth ',
            budget: '1250,5',
            allCustomers: true,
        });
        await wrapper.find('form').trigger('submit');
        await flushPromises();
        expect(api.createMarketingActivity).toHaveBeenCalledOnce();
        expect(api.createMarketingActivity.mock.calls[0][0]).toMatchObject({
            goal: 'Sales growth',
            budget: 125050,
        });
        expect(wrapper.text()).toContain('The period has already ended');
        expect(wrapper.emitted('created')).toBeUndefined();
    });

    it('sends every chosen price type, the first as the activity type, and none extra for one', async () => {
        api.createMarketingActivity.mockResolvedValue({ id: '9' });
        const filed = async (codes: string[]): Promise<Record<string, unknown>> => {
            api.createMarketingActivity.mockClear();
            const wrapper = mount(MarketingActivityForm, { global: { plugins: [i18n] } });
            await flushPromises();
            const vm = wrapper.vm as unknown as { $: { setupState: Record<string, object> } };
            Object.assign(vm.$.setupState.form, {
                title: 'T',
                priceTypeCode: codes[0],
                priceTypeCodes: codes,
                facetCode: 'group',
                facetValueCode: 'group-a',
                percent: '7',
                periodFrom: '2026-12-01',
                periodTo: '2027-01-01',
                justification: 'why',
                allCustomers: true,
            });
            await wrapper.find('form').trigger('submit');
            await flushPromises();
            wrapper.unmount();
            return api.createMarketingActivity.mock.calls[0][0] as Record<string, unknown>;
        };
        expect(await filed(['price-type-retail', 'price-type-vip'])).toMatchObject({
            priceTypeCode: 'price-type-retail',
            priceTypeCodes: ['price-type-retail', 'price-type-vip'],
        });
        expect(await filed(['price-type-vip'])).toMatchObject({
            priceTypeCode: 'price-type-vip',
            priceTypeCodes: null,
        });
    });

    it('offers a viewer without the client right no participant picker and sends no customer', async () => {
        rights.hasPermission.mockReturnValue(false);
        api.createMarketingActivity.mockResolvedValue({ id: '9' });
        const wrapper = mount(MarketingActivityForm, {
            props: { partnerId: '3' },
            global: { plugins: [i18n] },
        });
        await flushPromises();
        expect(wrapper.find('[data-field="partnerId"]').exists()).toBe(false);
        expect(wrapper.find('[data-field="counterpartyIds"]').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('All customers (no partner)');
        const vm = wrapper.vm as unknown as { $: { setupState: Record<string, object> } };
        Object.assign(vm.$.setupState.form, {
            title: 'T',
            priceTypeCode: 'price-type-wholesale',
            facetCode: 'group',
            facetValueCode: 'group-a',
            percent: '7',
            periodFrom: '2026-12-01',
            periodTo: '2027-01-01',
            justification: 'why',
        });
        await wrapper.find('form').trigger('submit');
        await flushPromises();
        expect(api.createMarketingActivity.mock.calls[0][0]).toMatchObject({
            partnerId: null,
            counterpartyIds: null,
        });
        expect(api.fetchPartner).not.toHaveBeenCalled();
        expect(api.fetchPartnerCounterparties).not.toHaveBeenCalled();
        expect(api.searchDiscountCounterparties).not.toHaveBeenCalled();
    });

    it('a partner link names its only counterparty and sends both', async () => {
        api.createMarketingActivity.mockResolvedValue({ id: '9' });
        api.fetchPartner.mockResolvedValue({ id: '3', name: 'partner-a' });
        api.fetchPartnerCounterparties.mockResolvedValue({
            items: [{ counterpartyId: '11', name: 'customer-123' }],
            totalItems: 1,
        });
        const wrapper = mount(MarketingActivityForm, {
            props: { partnerId: '3' },
            global: { plugins: [i18n] },
        });
        await flushPromises();
        expect(wrapper.text()).toContain('partner-a');
        const vm = wrapper.vm as unknown as { $: { setupState: Record<string, object> } };
        Object.assign(vm.$.setupState.form, {
            title: 'T',
            priceTypeCode: 'price-type-wholesale',
            facetCode: 'group',
            facetValueCode: 'group-a',
            percent: '7',
            periodFrom: '2026-12-01',
            periodTo: '2027-01-01',
            justification: 'why',
        });
        await wrapper.find('form').trigger('submit');
        await flushPromises();
        expect(api.createMarketingActivity.mock.calls[0][0]).toMatchObject({
            partnerId: '3',
            counterpartyIds: ['11'],
        });
    });
});

describe('MarketingActivityForm draft', () => {
    const open = async () => {
        const wrapper = mount(MarketingActivityForm, { global: { plugins: [i18n] } });
        await flushPromises();
        return wrapper;
    };
    const titleOf = (w: Awaited<ReturnType<typeof open>>): string =>
        w.find<HTMLInputElement>('[data-field="title"] input').element.value;

    beforeEach(() => {
        sessionStorage.clear();
        rights.administrator = { id: '7' };
    });

    it('brings typed values back after a reload and lets the person discard them', async () => {
        const first = await open();
        await first.find('[data-field="title"] input').setValue('Spring promotion');
        first.unmount();

        const second = await open();
        expect(titleOf(second)).toBe('Spring promotion');
        expect(second.find('[data-testid="form-draft-restored"]').exists()).toBe(true);
        await second.find('[data-testid="form-draft-restored"] button').trigger('click');
        expect(titleOf(second)).toBe('');
        second.unmount();

        const third = await open();
        expect(third.find('[data-testid="form-draft-restored"]').exists()).toBe(false);
        third.unmount();
    });

    it('keeps a draft out of another user session and clears it once the activity is created', async () => {
        const first = await open();
        await first.find('[data-field="title"] input').setValue('Mine');
        first.unmount();
        rights.administrator = { id: '8' };
        const other = await open();
        expect(titleOf(other)).toBe('');
        other.unmount();

        rights.administrator = { id: '7' };
        api.createMarketingActivity.mockResolvedValue({ id: '9' });
        const again = await open();
        const vm = again.vm as unknown as { $: { setupState: Record<string, object> } };
        Object.assign(vm.$.setupState.form, {
            title: 'Mine',
            priceTypeCode: 'price-type-wholesale',
            facetCode: 'group',
            facetValueCode: 'group-a',
            percent: '7',
            periodFrom: '2026-12-01',
            periodTo: '2027-01-01',
            justification: 'why',
            allCustomers: true,
        });
        await again.find('form').trigger('submit');
        await flushPromises();
        expect(again.emitted('created')).toBeDefined();
        again.unmount();
        const fresh = await open();
        expect(titleOf(fresh)).toBe('');
        fresh.unmount();
    });

    it('reads the partner of a restored draft again, so the picker shows its name', async () => {
        rights.hasPermission.mockReturnValue(true);
        api.fetchPartner.mockResolvedValue({ id: '3', name: 'Partner Three' });
        const first = await open();
        const vm = first.vm as unknown as { $: { setupState: Record<string, object> } };
        Object.assign(vm.$.setupState.form, {
            title: 'Draft',
            allCustomers: false,
            partnerId: '3',
        });
        first.unmount();
        api.fetchPartner.mockClear();

        const second = await open();
        expect(api.fetchPartner).toHaveBeenCalledWith('3');
        second.unmount();
    });
});
