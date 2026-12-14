// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import MvErrorSummary from '../../components/MvErrorSummary/MvErrorSummary.vue';
import { focusFormField } from '../../utils/focusFormField';

afterEach(() => {
    document.body.innerHTML = '';
});

describe('MvErrorSummary', () => {
    it('links a line that names a field and focuses it on click', async () => {
        document.body.innerHTML = '<div id="f-rate"><input /></div>';
        const wrapper = mount(MvErrorSummary, {
            props: {
                title: 'Problems',
                items: [{ id: 'f-rate', text: 'Rate' }, { text: 'Other' }],
            },
        });
        expect(wrapper.findAll('a')).toHaveLength(1);
        await wrapper.find('a').trigger('click');
        expect(document.activeElement).toBe(document.querySelector('#f-rate input'));
    });

    it('opens a collapsed section and reports a field that cannot take focus', () => {
        document.body.innerHTML =
            '<details><div id="a"><input /></div></details><div id="b"><input disabled /></div>';
        expect(focusFormField('a')).toBe(true);
        expect(document.querySelector('details')?.open).toBe(true);
        expect(focusFormField('b')).toBe(false);
        expect(focusFormField('missing')).toBe(false);
    });
});
