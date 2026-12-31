// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import GroupName from '../../components/pickers/GroupName.vue';

describe('GroupName', () => {
    it('shows the ancestor path and indents by depth', () => {
        const w = mount(GroupName, {
            props: { name: 'Filters', path: 'Parts / Trucks', depth: 2 },
        });
        expect(w.text()).toContain('Filters');
        expect(w.find('.group-name__path').text()).toBe('Parts / Trucks');
        expect(w.attributes('style')).toContain('32px');
    });

    it('shows a flat or top-level member without a path line', () => {
        const w = mount(GroupName, { props: { name: 'Brand A', path: '', depth: 0 } });
        expect(w.find('.group-name__path').exists()).toBe(false);
        expect(w.attributes('style')).toContain('0px');
    });
});
