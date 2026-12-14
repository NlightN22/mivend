// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { MvSelect } from '@mivend/ui-kit';
import { i18n, setLocale } from '../../i18n';

const rights = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (name: string) => rights.list.includes(name) }),
}));
vi.mock('../../api/commercialPolicies', () => ({
    searchPolicyPartners: vi.fn(async () => []),
    searchPolicyGroups: vi.fn(async () => []),
}));

import PolicyScopeFields from '../../components/settings/policies/PolicyScopeFields.vue';
import { blankPolicyForm, inputOfForm, type PolicyForm } from '../../utils/commercialPolicyForm';

const saved = (): PolicyForm => ({
    ...blankPolicyForm(),
    customerKind: 'partners',
    customerIds: ['uuid-1'],
    productKind: 'facet-values',
    facetValueIds: ['5'],
    names: { 'uuid-1': 'Partner One', '5': 'Value Five' },
});

const mountWith = (form: PolicyForm): VueWrapper => {
    const wrapper = mount(PolicyScopeFields, {
        props: {
            modelValue: form,
            errors: {},
            'onUpdate:modelValue': (next: PolicyForm) => wrapper.setProps({ modelValue: next }),
        },
        global: { plugins: [i18n] },
    });
    return wrapper;
};

const offered = (wrapper: VueWrapper, index: number): string[] =>
    wrapper
        .findAllComponents(MvSelect)
        [index].props('options')
        .map((o: { value: string | number }) => String(o.value));

describe('PolicyScopeFields without the directory rights', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        setLocale('en');
        rights.list = ['ManageCommercialSettings'];
    });

    it('offers only unrestricted scopes for a new policy and names the missing rights', () => {
        const wrapper = mountWith(blankPolicyForm());
        expect(offered(wrapper, 0)).toEqual(['all']);
        expect(offered(wrapper, 1)).toEqual(['all']);
        for (const right of ['ReadPartners', 'ReadCounterparty', 'ReadCatalog'])
            expect(wrapper.text()).toContain(right);
    });

    it('keeps a saved scope readable, unsearchable and unchanged on save', () => {
        const form = saved();
        const wrapper = mountWith(form);
        expect(wrapper.text()).toContain('Partner One');
        expect(wrapper.text()).toContain('Value Five');
        expect(wrapper.find('input[type="text"]:not([readonly])').exists()).toBe(false);
        expect(offered(wrapper, 0)).toEqual(['all', 'partners']);
        expect(inputOfForm('limit', form, { uuid: 'p', expectedRevision: 1 }).scope).toEqual({
            customerKind: 'partners',
            customerIds: ['uuid-1'],
            productKind: 'facet-values',
            facetValueIds: ['5'],
        });
    });

    it('restores the saved entries when the kind is switched away and back', async () => {
        const form = saved();
        const wrapper = mountWith(form);
        const kinds = wrapper.findAllComponents(MvSelect)[0];
        kinds.vm.$emit('update:modelValue', 'all');
        kinds.vm.$emit('update:modelValue', 'partners');
        await wrapper.vm.$nextTick();
        expect(form.customerIds).toEqual(['uuid-1']);
    });

    it('offers every kind and no hint to a role that holds the rights', () => {
        rights.list = ['ReadPartners', 'ReadCounterparty', 'ReadCatalog'];
        const wrapper = mountWith(blankPolicyForm());
        expect(offered(wrapper, 0)).toEqual(['all', 'partners', 'counterparty-groups']);
        expect(offered(wrapper, 1)).toEqual(['all', 'facet-values']);
        expect(wrapper.find('[data-testid="policy-scope-locked"]').exists()).toBe(false);
    });
});
