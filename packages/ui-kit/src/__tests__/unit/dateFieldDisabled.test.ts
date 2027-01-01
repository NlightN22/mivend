// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import MvDateField from '../../components/MvDateField/MvDateField.vue';

window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
})) as typeof window.matchMedia;

describe('MvDateField disabled', () => {
    it('disables the text input and the calendar button', () => {
        const wrapper = mount(MvDateField, { props: { modelValue: '2027-03-01', disabled: true } });
        expect(wrapper.find('input').attributes('disabled')).toBeDefined();
        expect(wrapper.find('button').attributes('disabled')).toBeDefined();
    });

    it('stays editable by default', () => {
        const wrapper = mount(MvDateField, { props: { modelValue: '' } });
        expect(wrapper.find('input').attributes('disabled')).toBeUndefined();
    });
});
