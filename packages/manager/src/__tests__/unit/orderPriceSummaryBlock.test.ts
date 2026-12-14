// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import type { OrderDetailLine } from '../../api/orderDetail';
import { trace } from './priceTraceFixtures';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/orderLineDecisionTrace', () => ({ fetchOrderLineTraces: api.fetch }));

import OrderPriceSummary from '../../components/order-detail/OrderPriceSummary.vue';

const line = (id: string): OrderDetailLine =>
    ({ id, quantity: 2, productVariant: { sku: `SKU-${id}`, name: id } }) as OrderDetailLine;

function render(ids: string[], goodsTotal: number): VueWrapper {
    return mount(OrderPriceSummary, {
        props: { orderId: 'order-1', lines: ids.map(line), goodsTotal, currencyCode: 'USD' },
        global: { plugins: [i18n] },
        attachTo: document.body,
    });
}

const row = (w: VueWrapper, key: string): string =>
    w.get(`[data-testid="doc-total-${key}"]`).text();

describe('Order price summary block', () => {
    beforeEach(async () => {
        api.fetch.mockReset();
        document.body.innerHTML = '';
        await setLocale('en');
    });

    it('reads once for all lines, shows the sums and opens the breakdown', async () => {
        api.fetch.mockResolvedValue([trace({ orderLineId: 'a' }), trace({ orderLineId: 'b' })]);
        const wrapper = render(['a', 'b'], 38000);
        await flushPromises();
        expect(api.fetch).toHaveBeenCalledTimes(1);
        expect(row(wrapper, 'before')).toContain('$400.00');
        expect(row(wrapper, 'operative')).toContain('-$20.00');
        expect(row(wrapper, 'marketing')).toContain('$0.00');
        expect(row(wrapper, 'total')).toContain('$380.00');
        await wrapper.get('button').trigger('click');
        expect(document.body.textContent).toContain('SKU-a');
        expect(document.body.textContent).toContain('Price that applied');
        expect(api.fetch).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    it('shows unknown, not zero, without a stored decision, in Russian', async () => {
        await setLocale('ru');
        api.fetch.mockResolvedValue([]);
        const wrapper = render(['a'], 19000);
        await flushPromises();
        for (const key of ['before', 'special-terms', 'marketing', 'operative'])
            expect(row(wrapper, key)).toContain('Неизвестно');
        expect(wrapper.text()).toContain('решение по цене не сохранено');
        wrapper.unmount();
    });

    it('keeps the goods total and says so when loading fails', async () => {
        api.fetch.mockRejectedValue(new Error('x'));
        const wrapper = render(['a'], 19000);
        await flushPromises();
        expect(wrapper.text()).toContain('Could not load the price decisions');
        expect(row(wrapper, 'before')).toContain('Unknown');
        expect(row(wrapper, 'total')).toContain('$190.00');
        wrapper.unmount();
    });
});
