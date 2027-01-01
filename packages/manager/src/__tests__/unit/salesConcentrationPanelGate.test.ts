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
vi.mock('../../components/dashboard/SalesConcentrationCard.vue', () => ({
    default: { template: '<div data-testid="card" />' },
}));

import SalesConcentrationPanel from '../../components/dashboard/SalesConcentrationPanel.vue';

const mountIt = (allowed: boolean): ReturnType<typeof mount> => {
    gate.allowed = allowed;
    return mount(SalesConcentrationPanel, { global: { plugins: [i18n] } });
};

describe('SalesConcentrationPanel', () => {
    beforeEach(async () => {
        await setLocale('en');
    });

    it('shows the tile with the right', () => {
        expect(mountIt(true).find('[data-testid="card"]').exists()).toBe(true);
    });

    it('shows the named reason without the right and reads no data', () => {
        const w = mountIt(false);
        expect(w.find('[data-testid="card"]').exists()).toBe(false);
        expect(w.find('[data-testid="sales-concentration-blocked"]').text()).toContain('analytics');
    });
});
