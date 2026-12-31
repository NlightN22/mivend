// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n } from '../../i18n';

const api = vi.hoisted(() => ({ fetchLiveTermsOfContract: vi.fn() }));
vi.mock('../../api/contractRelatedTerms', () => ({
    fetchLiveTermsOfContract: api.fetchLiveTermsOfContract,
}));
vi.mock('../../components/contracts/contractTypes', () => ({
    contractTypeLabel: (v: string) => v,
    loadNonCreditTypes: vi.fn(),
    nonCreditTypes: ref<string[]>([]),
    noAutoRenewalTypes: ref<string[]>([]),
}));

import ContractFormModal from '../../components/contracts/ContractFormModal.vue';
import { contractTermsLink } from '../../utils/partnerTermsLinks';

const lookups = {
    organizationOptions: ref([]),
    priceTypeOptions: ref([]),
    defaultCurrency: ref('RUB'),
    currencyOptions: ref([]),
    organizationName: (id: string) => id,
    priceTypeName: (id: string) => id,
};
const contract = {
    id: '1',
    number: '1000000042',
    version: 1,
    name: 'Supply',
    organizationId: 'org',
    priceTypeId: 'wholesale',
    currency: 'RUB',
    isActive: true,
    contractKind: 'supply',
    paymentKind: 'postpay',
};
const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
});

const open = async (editing: boolean): Promise<VueWrapper> => {
    const wrapper = mount(ContractFormModal, {
        props: {
            contract: editing ? (contract as never) : undefined,
            counterpartyId: '5',
            siblings: [],
            settings: { maxTermMonths: 60, expiringDays: 30 } as never,
            lookups: lookups as never,
        },
        global: { plugins: [i18n, router], stubs: { teleport: true } },
    });
    await flushPromises();
    return wrapper;
};

describe('editing a contract with live special terms', () => {
    beforeEach(() => {
        api.fetchLiveTermsOfContract.mockReset();
        window.matchMedia = ((query: string) => ({
            matches: false,
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        })) as unknown as typeof window.matchMedia;
    });

    it('warns with the count and the numbers, and links to the filtered list', async () => {
        api.fetchLiveTermsOfContract.mockResolvedValue({ total: 4, numbers: ['11', '12', '13'] });
        const wrapper = await open(true);
        const notice = wrapper.get('[data-testid="contract-related-terms"]');
        expect(api.fetchLiveTermsOfContract).toHaveBeenCalledWith('1000000042', '5');
        expect(notice.text()).toContain('4');
        expect(notice.text()).toContain('11, 12, 13');
        expect(notice.get('a').attributes('href')).toBe(contractTermsLink('1000000042'));
    });

    it('stays quiet without live terms, on a read failure and when creating a contract', async () => {
        api.fetchLiveTermsOfContract.mockResolvedValue({ total: 0, numbers: [] });
        expect((await open(true)).find('[data-testid="contract-related-terms"]').exists()).toBe(
            false,
        );
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        api.fetchLiveTermsOfContract.mockRejectedValue(new Error('down'));
        expect((await open(true)).find('[data-testid="contract-related-terms"]').exists()).toBe(
            false,
        );
        api.fetchLiveTermsOfContract.mockClear();
        await open(false);
        expect(api.fetchLiveTermsOfContract).not.toHaveBeenCalled();
    });
});
