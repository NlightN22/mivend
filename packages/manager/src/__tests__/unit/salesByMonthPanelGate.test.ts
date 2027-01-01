// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n, setLocale } from '../../i18n';

const gate = vi.hoisted(() => ({ allowed: true }));
vi.mock('../../composables/usePermissionGate', () => ({
    usePermissionGate: () => ({
        allowed: {
            get value() {
                return gate.allowed;
            },
        },
        reason: { value: 'You have no right for reading analytics.' },
    }),
}));
vi.mock('../../components/dashboard/SalesByMonthCard.vue', () => ({
    default: { template: '<div data-testid="card" />' },
}));

import SalesByMonthPanel from '../../components/dashboard/SalesByMonthPanel.vue';

const mountIt = (allowed: boolean): ReturnType<typeof mount> => {
    gate.allowed = allowed;
    return mount(SalesByMonthPanel, { global: { plugins: [i18n] } });
};

describe('SalesByMonthPanel', () => {
    beforeEach(async () => {
        await setLocale('en');
    });

    it('shows the card with the right', () => {
        expect(mountIt(true).find('[data-testid="card"]').exists()).toBe(true);
    });

    it('shows the named reason instead of a hidden panel without the right, and reads no data', () => {
        const wrapper = mountIt(false);
        expect(wrapper.find('[data-testid="card"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="sales-by-month-blocked"]').text()).toContain(
            'reading analytics',
        );
    });
});
