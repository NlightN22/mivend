// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import MvErrorState from '../../components/MvErrorState/MvErrorState.vue';

describe('MvErrorState', () => {
    it('renders the retry label given by the consumer and emits retry', async () => {
        const wrapper = mount(MvErrorState, {
            props: { title: 'Failed', retryLabel: 'Повторить' },
        });
        expect(wrapper.find('button').text()).toBe('Повторить');
        await wrapper.find('button').trigger('click');
        expect(wrapper.emitted('retry')).toHaveLength(1);
    });
});
