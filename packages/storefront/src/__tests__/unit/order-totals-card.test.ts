// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import { i18n, setLocale } from '../../i18n';
import OrderTotalsCard from '../../pages/orders/OrderTotalsCard.vue';
import type { OrderDetail } from '../../pages/orders/useOrderDetail';

const order = (shippableAmount: number): OrderDetail =>
    ({
        currencyCode: 'RUB',
        lines: [],
        subTotalWithTax: 100000,
        shippingWithTax: 0,
        totalWithTax: 100000,
        shippableAmount,
        customFields: { erpPaidAmount: null },
    }) as never;

const card = (o: OrderDetail) =>
    mount(OrderTotalsCard, { props: { order: o }, global: { plugins: [i18n] } });

afterEach(() => setLocale('en'));

describe('OrderTotalsCard potential shipment amount', () => {
    it('shows one total when everything can ship', () => {
        const wrapper = card(order(100000));
        expect(wrapper.find('[data-testid="order-shippable-total"]').exists()).toBe(false);
        expect(wrapper.find('[data-testid="order-ordered-total"]').classes()).toContain(
            'otc-total',
        );
    });

    it('makes the shippable amount the large total and the ordered total the smaller one', () => {
        const wrapper = card(order(40000));
        expect(wrapper.find('[data-testid="order-shippable-total"]').classes()).toContain(
            'otc-total',
        );
        expect(wrapper.find('[data-testid="order-ordered-total"]').classes()).not.toContain(
            'otc-total',
        );
        expect(wrapper.text()).toContain('Potential shipment amount');
    });

    it('is translated to Russian', async () => {
        await setLocale('ru');
        expect(card(order(40000)).text()).toContain('Потенциальная сумма отгрузки');
    });
});
