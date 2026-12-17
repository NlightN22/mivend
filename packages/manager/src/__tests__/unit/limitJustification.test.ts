// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';

import { i18n } from '../../i18n';
import LimitJustification from '../../components/contracts/limit/LimitJustification.vue';

const plugins = [i18n];

describe('LimitJustification', () => {
    it('fills an empty field with the template and appends it to a typed text', async () => {
        const wrapper = mount(LimitJustification, {
            props: {
                modelValue: '',
                'onUpdate:modelValue': (v: string) => wrapper.setProps({ modelValue: v }),
            },
            global: { plugins },
        });
        await wrapper.get('[data-testid="limit-template"]').trigger('click');
        const template = wrapper.props('modelValue') as string;
        expect(template).toBe(i18n.global.t('contracts.limit.template'));
        expect(template.split('\n\n')).toHaveLength(4);
        await wrapper.setProps({ modelValue: 'My own start' });
        await wrapper.get('[data-testid="limit-template"]').trigger('click');
        expect(wrapper.props('modelValue')).toBe(`My own start\n\n${template}`);
    });

    it('counts the characters, warns below the minimum and shows the example on demand', async () => {
        const wrapper = mount(LimitJustification, {
            props: { modelValue: 'short' },
            global: { plugins },
        });
        expect(wrapper.get('[data-testid="limit-count"]').text()).toContain('5');
        expect(wrapper.text()).toContain(
            i18n.global.t('contracts.limit.justificationShort', { min: 40 }),
        );
        expect(wrapper.find('[data-testid="limit-example"]').exists()).toBe(false);
        await wrapper.get('[data-testid="limit-example-toggle"]').trigger('click');
        expect(wrapper.get('[data-testid="limit-example"]').text()).toBe(
            i18n.global.t('contracts.limit.example'),
        );
    });
});
