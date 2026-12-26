// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import OrderConfirmHint from '../../components/order-detail/OrderConfirmHint.vue';
import en from '../../i18n/en/orderDetail';
import ru from '../../i18n/ru/orderDetail';

const stubs = { MvTooltip: { template: '<div><slot name="trigger" /><slot /></div>' } };

describe('order confirmation hint', () => {
    it.each([
        ['en', 'Confirming the order reserves the stock', 'wait term ends'],
        ['ru', 'При подтверждении заказа товар резервируется', 'срок ожидания'],
    ])('says what confirming does and when an order is cancelled (%s)', (locale, what, when) => {
        const i18n = createI18n({
            legacy: false,
            locale,
            messages: { en: { orderDetail: en }, ru: { orderDetail: ru } },
        });
        const wrapper = mount(OrderConfirmHint, {
            props: { days: 5 },
            global: { plugins: [i18n], stubs },
        });
        expect(wrapper.text()).toContain(what);
        expect(wrapper.text()).toContain(when);
        expect(wrapper.get('button').attributes('aria-label')).toBeTruthy();
    });

    it('says nothing about cancellation for an order the expiry job never cancels', () => {
        const i18n = createI18n({
            legacy: false,
            locale: 'en',
            messages: { en: { orderDetail: en } },
        });
        const wrapper = mount(OrderConfirmHint, {
            props: { days: null },
            global: { plugins: [i18n], stubs },
        });
        expect(wrapper.text()).not.toContain('cancelled');
    });
});
