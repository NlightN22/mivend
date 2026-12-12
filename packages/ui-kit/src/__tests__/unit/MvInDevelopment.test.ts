// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import MvInDevelopment from '../../components/MvInDevelopment/MvInDevelopment.vue';

describe('MvInDevelopment', () => {
    it('shows the badge text and a muted placeholder instead of a value', () => {
        const wrapper = mount(MvInDevelopment, { props: { badge: 'In development' } });
        expect(wrapper.text()).toContain('In development');
        expect(wrapper.find('.mv-in-development__value').text()).toBe('—');
    });

    it('takes a custom placeholder', () => {
        const wrapper = mount(MvInDevelopment, { props: { badge: 'Soon', placeholder: '0 %' } });
        expect(wrapper.find('.mv-in-development__value').text()).toBe('0 %');
    });
});
