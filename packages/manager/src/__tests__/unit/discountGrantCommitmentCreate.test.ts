// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({
    fetchCounterpartyContractTerms: vi.fn(),
    fetchContractCommitments: vi.fn(),
    fetchCounterpartyParty: vi.fn(),
    hasPermission: vi.fn(),
}));
vi.mock('../../api/contracts', () => ({
    fetchCounterpartyContractTerms: api.fetchCounterpartyContractTerms,
}));
vi.mock('../../api/contractCommitments', () => ({
    fetchContractCommitments: api.fetchContractCommitments,
}));
vi.mock('../../api/specialTermsParties', () => ({
    fetchCounterpartyParty: api.fetchCounterpartyParty,
}));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: api.hasPermission }),
}));
vi.mock('../../components/contracts/CommitmentFormModal.vue', () => ({
    default: { name: 'CommitmentFormModal', props: ['contract'], template: '<div />' },
}));

import DiscountGrantCommitmentFields from '../../components/discounts/DiscountGrantCommitmentFields.vue';

const BUTTON = '[data-testid="grant-commitment-create"]';

async function mountFields(reason = ''): Promise<ReturnType<typeof mount>> {
    const wrapper = mount(DiscountGrantCommitmentFields, {
        props: { counterpartyIds: ['11'], reason },
        global: { plugins: [i18n] },
    });
    await flushPromises();
    return wrapper;
}

beforeEach(async () => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
    await setLocale('en');
    api.hasPermission.mockReturnValue(true);
    api.fetchCounterpartyContractTerms.mockResolvedValue([
        { id: '5', number: '100', name: 'contract-a', isActive: true },
    ]);
    api.fetchContractCommitments.mockResolvedValue([]);
});

describe('DiscountGrantCommitmentFields: creating a commitment in place', () => {
    it('selects the created commitment and drops the exception reason', async () => {
        const wrapper = await mountFields();
        await wrapper.setProps({ reason: 'not signed yet' });
        await wrapper.find(BUTTON).trigger('click');
        const modal = wrapper.findComponent({ name: 'CommitmentFormModal' });
        expect(modal.props('contract')).toMatchObject({ id: '5' });
        modal.vm.$emit('saved', { id: '77', number: '900', isActive: true, target: '10' });
        await flushPromises();
        expect(wrapper.emitted('update:commitmentId')?.at(-1)).toEqual(['77']);
        expect(wrapper.emitted('update:reason')?.at(-1)).toEqual(['']);
        expect(wrapper.findComponent({ name: 'CommitmentFormModal' }).exists()).toBe(false);
    });

    it('offers no creation without the contract management right', async () => {
        api.hasPermission.mockReturnValue(false);
        const wrapper = await mountFields();
        expect(wrapper.find(BUTTON).exists()).toBe(false);
    });
});
