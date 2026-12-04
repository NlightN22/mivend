// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

vi.mock('../../api/territoryProduct', () => ({
    searchFacets: vi.fn(async () => []),
    searchFacetValues: vi.fn(async () => []),
}));

import FacetValuePicker from '../../components/pickers/FacetValuePicker.vue';

const picker = (values: string[]) => {
    setLocale('en');
    return mount(FacetValuePicker, {
        props: { modelValue: values, names: {}, initialFacet: null },
        global: { plugins: [i18n] },
    });
};

describe('FacetValuePicker with values whose names are not loaded', () => {
    it('shows every stored value, lets it be removed and offers no other property', async () => {
        const wrapper = picker(['5', '7']);
        expect(wrapper.text()).toContain('#5');
        expect(wrapper.text()).toContain('#7');
        expect(wrapper.find('input').exists()).toBe(false);
        await wrapper.find('.range-chips__remove').trigger('click');
        expect(wrapper.emitted('update:modelValue')).toEqual([[['7']]]);
    });

    it('takes the property of the stored values once the names arrive', async () => {
        const wrapper = picker(['5']);
        await wrapper.setProps({
            initialFacet: { id: '9', label: 'Viscosity' },
            names: { '5': '5W-30' },
        });
        expect(wrapper.text()).toContain('Viscosity');
        expect(wrapper.text()).toContain('5W-30');
    });
});
