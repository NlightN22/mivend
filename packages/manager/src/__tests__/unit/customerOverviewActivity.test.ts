// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ metrics: vi.fn() }));
vi.mock('../../api/counterpartyMetrics', () => ({ fetchCounterpartyMetrics: api.metrics }));
vi.mock('../../composables/useCurrency', () => ({
    useCurrency: () => ({
        currencyCode: ref('USD'),
        formatWhole: (n: number) => String(n),
        formatMinor: (n: number) => `$${(n / 100).toFixed(2)}`,
    }),
}));
vi.mock('../../components/customers/CustomerTradingPoints.vue', () => ({
    default: { template: '<div />' },
}));
vi.mock('../../stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => false }) }));

import CustomerOverviewTab from '../../components/customers/CustomerOverviewTab.vue';

const mountTab = (): ReturnType<typeof mount> =>
    mount(CustomerOverviewTab, {
        props: {
            customer: { id: '9', contacts: [], priceType: null, tradingPoints: [] } as never,
            credit: { creditLimit: 1000, creditBalance: 0, paymentDelayDays: 3 },
        },
        global: { plugins: [i18n] },
    });

describe('30-day activity next to the credit limit and term', () => {
    beforeEach(() => {
        setLocale('en');
        api.metrics.mockReset();
    });

    it('shows turnover, average order and ordering cycle', async () => {
        api.metrics.mockResolvedValue({
            salesLast30DaysMinor: 190000,
            averageOrderLast30DaysMinor: 47500,
            orderingCycleDaysLast30: 4.5,
        });
        const w = mountTab();
        await flushPromises();
        const block = w.text();
        expect(block).toContain('$1900.00');
        expect(block).toContain('$475.00');
        expect(block).toContain('4.5 days');
        expect(w.text()).toContain('Credit limit');
    });

    it('shows a dash for an unknown average and cycle, and nothing without the right', async () => {
        api.metrics.mockResolvedValue({
            salesLast30DaysMinor: 0,
            averageOrderLast30DaysMinor: null,
            orderingCycleDaysLast30: null,
        });
        const w = mountTab();
        await flushPromises();
        expect(w.get('[data-testid=activity-cycle]').text()).toContain('—');
        api.metrics.mockResolvedValue(null);
        const none = mountTab();
        await flushPromises();
        expect(none.find('[data-testid=activity-cycle]').exists()).toBe(false);
    });

    it('writes a fractional cycle with the locale separator and the genitive plural in ru', async () => {
        await setLocale('ru');
        api.metrics.mockResolvedValue({
            salesLast30DaysMinor: 1,
            averageOrderLast30DaysMinor: 1,
            orderingCycleDaysLast30: 4.5,
        });
        const w = mountTab();
        await flushPromises();
        expect(w.get('[data-testid=activity-cycle]').text()).toContain('4,5 дня');
        await setLocale('en');
    });
});
