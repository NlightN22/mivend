// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import MvAppMobileNav from '../../components/MvAppMobileNav/MvAppMobileNav.vue';

const stubs = { RouterLink: { template: '<a><slot /></a>' } };
const item = (key: string, icon: 'home' | 'customers' | 'more') => ({
    key,
    label: key,
    path: key === 'more' ? undefined : `/${key}`,
    icon,
});

describe('MvAppMobileNav', () => {
    it('spreads the tabs over the whole bar whatever their number', () => {
        const three = mount(MvAppMobileNav, {
            props: {
                items: [item('home', 'home'), item('customers', 'customers'), item('more', 'more')],
                activePath: '/',
            },
            global: { stubs },
        });
        expect(three.attributes('style')).toContain('--mv-mobile-nav-count: 3');
        const two = mount(MvAppMobileNav, {
            props: { items: [item('home', 'home'), item('more', 'more')], activePath: '/' },
            global: { stubs },
        });
        expect(two.attributes('style')).toContain('--mv-mobile-nav-count: 2');
    });
});
