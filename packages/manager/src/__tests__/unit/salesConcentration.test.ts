// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ fetchSalesConcentration: vi.fn() }));
vi.mock('../../api/salesConcentration', () => api);

import SalesConcentrationBody from '../../components/sales-concentration/SalesConcentrationBody.vue';
import {
    SALES_CONCENTRATION_WAIT_MS,
    useSalesConcentration,
} from '../../composables/useSalesConcentration';
import type { SalesConcentration } from '../../api/salesConcentration';

const row = (
    rank: number,
    name: string | null,
    cls: string,
): SalesConcentration['currencies'][number]['rows'][number] => ({
    rank,
    counterpartyId: name ? String(rank) : null,
    name,
    amount: '1000.00',
    share: '50.00',
    cumulativeShare: '50.00',
    abcClass: cls,
});

const card = (over: Partial<SalesConcentration> = {}): SalesConcentration => ({
    state: 'OK',
    classAPercent: 80,
    classBPercent: 15,
    rowLimit: 100,
    unresolvedCurrencies: [],
    currencies: [
        {
            currency: 'RUB',
            totalAmount: '2000.00',
            rankedCount: 2,
            notPositiveCount: 0,
            cut: false,
            classes: [{ abcClass: 'A', count: 1, amount: '1000.00', share: '50.00' }],
            rows: [row(1, 'Alpha', 'A'), row(2, null, 'C')],
        },
        {
            currency: 'EUR',
            totalAmount: '10.00',
            rankedCount: 1,
            notPositiveCount: 0,
            cut: false,
            classes: [],
            rows: [row(1, 'Beta', 'A')],
        },
    ],
    ...over,
});

const mountBody = (
    c: SalesConcentration | null,
    loading = false,
    failed = false,
): ReturnType<typeof mount> =>
    mount(SalesConcentrationBody, {
        props: { card: c, loading, failed },
        global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    });

describe('SalesConcentrationBody', () => {
    beforeEach(async () => {
        await setLocale('en');
    });

    it('shows the thresholds used, one block per currency and an unnamed row', () => {
        const w = mountBody(card());
        expect(w.find('[data-testid="concentration-thresholds"]').text()).toContain('80');
        expect(w.find('[data-testid="concentration-thresholds"]').text()).toContain('15');
        expect(w.findAll('[data-testid="concentration-currency"]')).toHaveLength(2);
        expect(w.text()).toContain('Alpha');
        expect(w.text()).toContain('Counterparty outside your visibility');
        expect(w.find('[data-testid="concentration-cut"]').exists()).toBe(false);
    });

    it('says the list is cut and never shows it as the whole', () => {
        const base = card();
        const cut = card({
            currencies: [{ ...base.currencies[0], cut: true, rankedCount: 250 }],
        });
        expect(mountBody(cut).find('[data-testid="concentration-cut"]').text()).toContain('250');
    });

    it('shows the loading skeleton, the empty text and the named states', () => {
        expect(mountBody(null, true).find('.mv-skeleton, [class*="skeleton"]').exists()).toBe(true);
        expect(mountBody(card({ currencies: [] })).text()).toContain('No sales in this period.');
        expect(mountBody(null, false, true).text()).toContain('does not answer');
        expect(mountBody(card({ state: 'TOO_LARGE' })).text()).toContain('Too many counterparties');
        expect(mountBody(card({ state: 'NOT_CONFIGURED' })).text()).toContain('not connected');
    });

    it('renders the Russian texts', async () => {
        await setLocale('ru');
        const w = mountBody(card());
        expect(w.text()).toContain('Пороги классов');
        expect(w.text()).toContain('Контрагент вне вашей видимости');
    });
});

const Probe = defineComponent({
    setup: () => useSalesConcentration(),
    template: '<div />',
});

describe('useSalesConcentration', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('ends with the failed state when analytics never answers', async () => {
        api.fetchSalesConcentration.mockReturnValue(new Promise(() => undefined));
        const vm = mount(Probe).vm as unknown as { loading: boolean; failed: boolean };
        expect(vm.loading).toBe(true);
        await vi.advanceTimersByTimeAsync(SALES_CONCENTRATION_WAIT_MS + 1);
        await flushPromises();
        expect(vm.loading).toBe(false);
        expect(vm.failed).toBe(true);
    });

    it('keeps the card when the answer is in time', async () => {
        api.fetchSalesConcentration.mockResolvedValue({ state: 'OK' });
        const vm = mount(Probe).vm as unknown as { failed: boolean; card: unknown };
        await flushPromises();
        expect(vm.failed).toBe(false);
        expect(vm.card).toEqual({ state: 'OK' });
    });
});
