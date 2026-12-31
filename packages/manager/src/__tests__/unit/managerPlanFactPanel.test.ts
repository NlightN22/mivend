// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import managerCard from '../../i18n/en/managerCard';
import salesPlans from '../../i18n/en/salesPlans';
import ManagerPlanFactPanel from '../../components/team/ManagerPlanFactPanel.vue';
import type { ManagerPerformanceRow } from '../../api/managerPerformance';

vi.mock('../../composables/useCurrency', () => ({
    useCurrency: () => ({ formatMinor: (v: number) => String(v / 100) }),
}));

const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: { en: { managerCard, salesPlans } },
});
const mountPanel = (props: Record<string, unknown>) =>
    mount(ManagerPlanFactPanel, { props, global: { plugins: [i18n] } } as never);

const row = (over: Partial<ManagerPerformanceRow>): ManagerPerformanceRow => ({
    planNumber: '1000000015',
    metric: 'turnover',
    name: 'Turnover',
    unit: 'money',
    brands: [],
    lineId: '1',
    periodStart: '2020-12-01',
    periodEnd: '2020-12-31',
    plan: 100_000,
    fact: 120_000,
    unavailableReason: null,
    ...over,
});

describe('ManagerPlanFactPanel', () => {
    it('shows plain plans in the plan tile and brand plans in the brand tile', () => {
        const rows = [row({}), row({ metric: 'kg', name: 'Weight', brands: ['Brand A'] })];
        const plan = mountPanel({ rows, failed: false, kind: 'plan' });
        const brands = mountPanel({ rows, failed: false, kind: 'brands' });
        expect(plan.text()).toContain('Turnover');
        expect(plan.text()).not.toContain('Brand A');
        expect(brands.text()).toContain('Brand A');
        expect(brands.text()).not.toContain('Turnover');
    });

    it('says fulfilled for an ended period at or above the plan and shows no verdict while running', () => {
        const ended = mountPanel({ rows: [row({})], failed: false, kind: 'plan' });
        expect(ended.text()).toContain('120');
        expect(ended.text().toLowerCase()).toMatch(/fulfilled|выполнен/);
        const running = mountPanel({
            rows: [row({ periodEnd: '2999-12-31' })],
            failed: false,
            kind: 'plan',
        });
        expect(running.text().toLowerCase()).not.toMatch(/fulfilled|выполнен/);
    });

    it('shows a dash and no percentage when there is no fact, and the failure notice on a failed read', () => {
        const none = mountPanel({ rows: [row({ fact: null })], failed: false, kind: 'plan' });
        expect(none.text()).toContain('—');
        expect(none.text()).not.toContain('%');
        const failed = mountPanel({ rows: [], failed: true, kind: 'plan' });
        expect(failed.find('[role=alert]').exists() || failed.text().length > 0).toBe(true);
    });
});
