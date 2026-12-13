// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import { candidate, trace } from './priceTraceFixtures';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/orderLineDecisionTrace', () => ({ fetchOrderLineTraces: api.fetch }));

import OrderLinePriceExplain from '../../components/order-detail/OrderLinePriceExplain.vue';
import { useOrderLineTrace } from '../../composables/useOrderLineTrace';

const global = { plugins: [i18n] };

function open(lineId = 'l1'): VueWrapper {
    const traces = useOrderLineTrace(() => 'order-1');
    const wrapper = mount(OrderLinePriceExplain, {
        props: { lineId, sku: 'SKU-1', currencyCode: 'USD', traces },
        global,
        attachTo: document.body,
    });
    return wrapper;
}

const body = (): string => document.body.textContent ?? '';

describe('Explain the price panel', () => {
    beforeEach(async () => {
        api.fetch.mockReset();
        document.body.innerHTML = '';
        await setLocale('en');
    });

    it('loads nothing until the action is used, then shows the winner and every candidate', async () => {
        api.fetch.mockResolvedValue([
            trace({
                candidates: [
                    candidate({ ruleId: 'win', percent: 5, reason: 'won', stepWinner: true }),
                    candidate({
                        kind: 'promo',
                        ruleId: 'promo-x',
                        step: 'marketing',
                        applicable: false,
                        percent: 9,
                        reason: 'threshold-not-reached',
                        have: 3,
                        need: 10,
                    }),
                ],
            }),
        ]);
        const wrapper = open();
        expect(api.fetch).not.toHaveBeenCalled();
        await wrapper.get('button').trigger('click');
        await flushPromises();
        expect(api.fetch).toHaveBeenCalledWith('order-1');
        const text = body();
        expect(text).toContain('$95.00');
        expect(text).toContain('win');
        expect(text).toContain('promo-x');
        expect(text).toContain('The purchase threshold was not reached (have 3, need 10)');
        expect(text.indexOf('Marketing')).toBeLessThan(text.indexOf('Operative'));
        expect(text).not.toContain('changed after confirmation');
    });

    it('warns when the line price changed after confirmation', async () => {
        api.fetch.mockResolvedValue([trace({ matchesCurrentPrice: false })]);
        const wrapper = open();
        await wrapper.get('button').trigger('click');
        await flushPromises();
        expect(body()).toContain('The line price changed after confirmation');
    });

    it('says so when the line has no stored decision, and when loading fails', async () => {
        api.fetch.mockResolvedValue([]);
        const wrapper = open();
        await wrapper.get('button').trigger('click');
        await flushPromises();
        expect(body()).toContain('No price decision was stored for this line');
        api.fetch.mockRejectedValue(new Error('x'));
        await wrapper.get('button').trigger('click');
        await flushPromises();
        expect(body()).toContain('Could not load the price decision');
    });

    it('renders in Russian', async () => {
        await setLocale('ru');
        api.fetch.mockResolvedValue([trace({ candidates: [candidate({ reason: 'won' })] })]);
        const wrapper = open();
        expect(wrapper.text()).toContain('Объяснить цену');
        await wrapper.get('button').trigger('click');
        await flushPromises();
        expect(body()).toContain('Применённая цена');
        expect(body()).toContain('Выиграло');
    });
});
