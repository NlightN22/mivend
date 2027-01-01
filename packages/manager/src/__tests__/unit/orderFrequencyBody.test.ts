// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { i18n, setLocale } from '../../i18n';
import OrderFrequencyBody from '../../components/order-frequency/OrderFrequencyBody.vue';
import type { OrderFrequency } from '../../api/orderFrequency';

const customer = (over: Record<string, unknown>) => ({
    counterpartyId: '1',
    name: 'One',
    orderCount: 3,
    medianIntervalDays: '7.00',
    intervalCount: 2,
    currencies: [
        {
            currency: 'RUB',
            orderCount: 2,
            ordersWithoutAmount: 0,
            amount: '200.00',
            averageCheck: '100.00',
        },
        {
            currency: 'EUR',
            orderCount: 1,
            ordersWithoutAmount: 0,
            amount: '50.00',
            averageCheck: '50.00',
        },
    ],
    ...over,
});
const card = (over: Partial<OrderFrequency>): OrderFrequency => ({
    state: 'OK',
    rowLimit: 20,
    cut: false,
    unresolvedCurrencies: [],
    customers: [customer({})],
    ...over,
});
const mountIt = (c: OrderFrequency): ReturnType<typeof mount> =>
    mount(OrderFrequencyBody, {
        props: { card: c, loading: false, failed: false },
        global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    });

describe('OrderFrequencyBody', () => {
    beforeEach(async () => {
        await setLocale('en');
    });

    it('shows every currency as its own figure without a sum', () => {
        const text = mountIt(card({})).find('tbody').text();
        expect(text).toContain('RUB');
        expect(text).toContain('EUR');
        expect(text).not.toContain('250');
    });

    it('says not enough orders when the median is empty, never zero', () => {
        const w = mountIt(card({ customers: [customer({ medianIntervalDays: null })] }));
        expect(w.find('[data-testid="order-frequency-median"]').text()).toBe('Not enough orders');
    });

    it('says when the list is cut and leaves an unseen customer unnamed', () => {
        const w = mountIt(
            card({ cut: true, customers: [customer({ counterpartyId: null, name: null })] }),
        );
        expect(w.find('[data-testid="order-frequency-cut"]').exists()).toBe(true);
        expect(w.find('tbody').text()).toContain('outside your visibility');
    });

    it('shows the state notice instead of figures', () => {
        const w = mountIt(card({ state: 'UNAVAILABLE', customers: [] }));
        expect(w.find('table').exists()).toBe(false);
        expect(w.text()).toContain('does not answer');
    });
});
