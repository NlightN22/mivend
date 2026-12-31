// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import enOrderDetail from '../../i18n/en/orderDetail';
import ruOrderDetail from '../../i18n/ru/orderDetail';

const auth = vi.hoisted(() => ({ allowed: true }));
const api = vi.hoisted(() => ({ dismissErpRestoredNote: vi.fn(async () => true) }));
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: () => auth.allowed }),
}));
vi.mock('../../api/orderErpTrace', () => api);

import OrderErpTrace from '../../components/order-detail/OrderErpTrace.vue';

const cancelled = {
    uuid: 'a',
    kind: 'cancelled',
    occurredAt: '2027-01-05T07:44:00Z',
    statusCode: 'CANCELLED',
    posted: false,
    cancelledLines: 2,
    totalLines: 2,
    dismissedAt: null,
    dismissedByName: null,
};
const restored = { ...cancelled, uuid: 'b', kind: 'restored', statusCode: 'SHIPPING' };

const render = (entries: unknown[], noteActive: boolean, locale: 'en' | 'ru' = 'en') =>
    mount(OrderErpTrace, {
        props: { orderId: '7', entries: entries as never, noteActive },
        global: {
            plugins: [
                createI18n({
                    legacy: false,
                    locale,
                    messages: {
                        en: { orderDetail: enOrderDetail },
                        ru: { orderDetail: ruOrderDetail },
                    },
                }),
            ],
        },
    });

beforeEach(() => {
    auth.allowed = true;
    api.dismissErpRestoredNote.mockClear();
});

describe('OrderErpTrace', () => {
    it('shows nothing for an order the ERP never reversed', () => {
        expect(render([], false).find('[data-testid="order-erp-trace"]').exists()).toBe(false);
    });

    it('lists the cancel with its facts and no invented reason', () => {
        const text = render([cancelled], false).text();
        expect(text).toContain('Cancelled by the ERP');
        expect(text).toContain('cancelled lines: 2 of 2');
        expect(text).toContain('The ERP stated no reason');
    });

    it('shows the restore note with an enabled dismiss control for a user with the right', async () => {
        const wrapper = render([cancelled, restored], true);
        expect(wrapper.text()).toContain('Restored by the ERP');
        const button = wrapper.find('[data-testid="order-erp-trace-dismiss"]');
        expect(button.attributes('disabled')).toBeUndefined();
        await button.trigger('click');
        await flushPromises();
        expect(api.dismissErpRestoredNote).toHaveBeenCalledWith('7');
        expect(wrapper.emitted('changed')).toHaveLength(1);
    });

    it('disables the dismiss control with a note when the user lacks the right', async () => {
        auth.allowed = false;
        const wrapper = render([cancelled, restored], true);
        const button = wrapper.find('[data-testid="order-erp-trace-dismiss"]');
        expect(button.attributes('disabled')).toBeDefined();
        expect(wrapper.text()).toContain('Dismissing needs the right to confirm orders');
        await button.trigger('click');
        expect(api.dismissErpRestoredNote).not.toHaveBeenCalled();
    });

    it('shows who dismissed the note and no control once it is closed', () => {
        const closed = {
            ...restored,
            dismissedAt: '2027-01-06T09:00:00Z',
            dismissedByName: 'Staff A',
        };
        const wrapper = render([cancelled, closed], false);
        expect(wrapper.text()).toContain('Staff A');
        expect(wrapper.find('[data-testid="order-erp-trace-dismiss"]').exists()).toBe(false);
    });

    it('has the same keys in both languages and renders Russian', () => {
        expect(Object.keys(enOrderDetail.erpTrace)).toEqual(Object.keys(ruOrderDetail.erpTrace));
        expect(render([cancelled], false, 'ru').text()).toContain('Отменён в ERP');
    });
});
