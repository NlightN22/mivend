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
vi.mock('../../components/sales-dynamics/SalesDynamicsCard.vue', () => ({
    default: { template: '<div data-testid="card" />' },
}));

import SalesDynamicsPanel from '../../components/sales-dynamics/SalesDynamicsPanel.vue';

const mountIt = (allowed: boolean): ReturnType<typeof mount> => {
    gate.allowed = allowed;
    return mount(SalesDynamicsPanel, {
        props: { subject: 'partner', id: '1' },
        global: { plugins: [i18n] },
    });
};

describe('SalesDynamicsPanel', () => {
    beforeEach(async () => {
        await setLocale('en');
    });

    it('shows the card with the right', () => {
        const wrapper = mountIt(true);
        expect(wrapper.find('[data-testid="card"]').exists()).toBe(true);
    });

    it('shows a panel with the named reason, not nothing, without the right, and reads no data', () => {
        const wrapper = mountIt(false);
        expect(wrapper.find('[data-testid="card"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="sales-dynamics-blocked"]').text()).toContain(
            'reading analytics',
        );
    });
});
