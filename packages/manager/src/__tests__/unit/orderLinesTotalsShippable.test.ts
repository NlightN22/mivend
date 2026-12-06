// @vitest-environment jsdom
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import OrderLinesTotals from '../../components/order-detail/OrderLinesTotals.vue';
import { i18n, setLocale } from '../../i18n';
import type { OrderDetail } from '../../api/orderDetail';

const order = (shippableAmount: number, soldTotalWithTax: number | null = null): OrderDetail =>
    ({
        currencyCode: 'RUB',
        lines: [],
        subTotalWithTax: 100000,
        shippingWithTax: 0,
        totalWithTax: 100000,
        shippableAmount,
        soldTotalWithTax,
        customFields: { erpPaidAmount: null },
    }) as never;

const totals = (o: OrderDetail): VueWrapper =>
    mount(OrderLinesTotals, {
        props: {
            order: o,
            retroTotal: null,
            lineDiscounts: new Map(),
            findings: [],
            consequences: new Map(),
        },
        global: { plugins: [i18n] },
    });

afterEach(() => setLocale('en'));

describe('OrderLinesTotals potential shipment amount', () => {
    it('shows one total when everything can ship', () => {
        const wrapper = totals(order(100000));
        expect(wrapper.find('[data-testid="doc-total-shippable"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="doc-total-total"]').classes()).toContain(
            'mv-doc-totals__row--total',
        );
    });

    it('emphasises the shippable amount and keeps the ordered total beside it', () => {
        const wrapper = totals(order(40000));
        const shippable = wrapper.find('[data-testid="doc-total-shippable"]');
        const ordered = wrapper.find('[data-testid="doc-total-total"]');
        expect(shippable.classes()).toContain('mv-doc-totals__row--total');
        expect(ordered.classes()).not.toContain('mv-doc-totals__row--total');
        expect(shippable.text()).toContain('Potential shipment amount');
        expect(ordered.text()).toContain('Ordered total');
    });

    it('labels both amounts in Russian', async () => {
        await setLocale('ru');
        const wrapper = totals(order(40000));
        expect(wrapper.find('[data-testid="doc-total-shippable"]').text()).toContain(
            'Потенциальная сумма отгрузки',
        );
        expect(wrapper.find('[data-testid="doc-total-total"]').text()).toContain('Сумма заказа');
    });

    it('leaves the sold total emphasis alone', () => {
        const wrapper = totals(order(40000, 90000));
        expect(wrapper.find('[data-testid="doc-total-shippable"]').exists()).toBe(false);
    });
});
