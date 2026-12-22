// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n } from '../../i18n';

const api = vi.hoisted(() => ({
    fetchPartner: vi.fn(),
    fetchCounterpartyNames: vi.fn(),
    requestDiscountGrant: vi.fn(),
}));
const auth = vi.hoisted(() => ({ administrator: { id: '7' } as { id: string } | null }));
vi.mock('../../stores/auth', () => ({ useAuthStore: () => auth }));
vi.mock('../../api/partners', () => ({
    fetchPartner: api.fetchPartner,
    fetchPartnerCounterparties: vi.fn(async () => ({ items: [], totalItems: 0 })),
}));
vi.mock('../../api/customers', () => ({ fetchCounterpartyNames: api.fetchCounterpartyNames }));
vi.mock('../../api/specialTermsParties', () => ({ fetchCounterpartyParty: vi.fn() }));
vi.mock('../../api/specialTerms', () => ({ fetchSpecialTerms: vi.fn() }));
vi.mock('../../api/discounts', () => ({
    requestDiscountGrant: api.requestDiscountGrant,
    saveDiscountGrantDraft: vi.fn(),
    submitDiscountGrantDraft: vi.fn(),
}));
vi.mock('../../composables/useCurrency', () => ({
    useCurrency: () => ({ currencyCode: ref('RUB') }),
}));
vi.mock('../../composables/useSpecialTermsOptions', () => ({
    useSpecialTermsOptions: () => ({ remember: vi.fn() }),
}));
vi.mock('../../composables/useDocumentTemplate', () => ({
    useDocumentTemplate: () => ({
        options: ref({ required: false, templates: [] }),
        selected: ref(null),
    }),
}));

import { useSpecialTermsForm } from '../../composables/useSpecialTermsForm';

const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
});

const open = async (query = '') => {
    await router.push(`/commercial-terms/special-terms/new${query}`);
    let state!: ReturnType<typeof useSpecialTermsForm>;
    const wrapper = mount(
        defineComponent({
            setup() {
                state = useSpecialTermsForm();
                return () => h('div');
            },
        }),
        { global: { plugins: [i18n, router] } },
    );
    await flushPromises();
    return { wrapper, state };
};

describe('special terms form draft', () => {
    beforeEach(() => {
        sessionStorage.clear();
        auth.administrator = { id: '7' };
        api.fetchPartner.mockReset().mockResolvedValue({ id: '3', name: 'Partner Three' });
        api.fetchCounterpartyNames.mockReset().mockResolvedValue(new Map([['11', 'Client']]));
    });

    it('brings typed values back, reads the partner and clients again, and discards on request', async () => {
        const first = await open();
        Object.assign(first.state.form, {
            title: 'Spring',
            partnerId: '3',
            counterpartyIds: ['11'],
        });
        first.wrapper.unmount();

        const second = await open();
        expect(second.state.restored.value).toBe(true);
        expect(second.state.form.title).toBe('Spring');
        expect(api.fetchPartner).toHaveBeenCalledWith('3');
        expect(api.fetchCounterpartyNames).toHaveBeenCalledWith(['11']);
        second.state.discardDraft();
        expect(second.state.form.title).toBe('');
        expect(second.state.form.partnerId).toBe('');
        second.wrapper.unmount();

        const third = await open();
        expect(third.state.restored.value).toBe(false);
        third.wrapper.unmount();
    });

    it('keeps no unsaved values for a renewal or a linked form, nor for another user', async () => {
        const first = await open();
        first.state.form.title = 'Mine';
        first.wrapper.unmount();

        const linked = await open('?partner=3');
        expect(linked.state.restored.value).toBe(false);
        expect(linked.state.form.title).toBe('');
        linked.wrapper.unmount();

        auth.administrator = { id: '8' };
        const other = await open();
        expect(other.state.form.title).toBe('');
        other.wrapper.unmount();
    });
});
