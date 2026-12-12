// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { i18n, setLocale } from '../../i18n';
import enPartners from '../../i18n/en/partners';
import ruPartners from '../../i18n/ru/partners';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/partners', () => ({ fetchPartnerCredit: api.fetch }));
vi.mock('../../composables/useCurrency', () => ({
    useCurrency: () => ({ currencyCode: ref('USD') }),
}));

import PartnerCredit from '../../components/partners/PartnerCredit.vue';

async function render(): Promise<ReturnType<typeof mount>> {
    const wrapper = mount(PartnerCredit, {
        props: { partnerId: '7' },
        global: { plugins: [i18n] },
    });
    await flushPromises();
    return wrapper;
}

describe('PartnerCredit', () => {
    beforeEach(() => {
        api.fetch.mockReset();
        setLocale('en');
    });

    it('shows the explicit limit and term of the partner', async () => {
        api.fetch.mockResolvedValue({ amount: '1500000.00', termDays: 21 });
        const wrapper = await render();
        expect(api.fetch).toHaveBeenCalledWith('7');
        expect(wrapper.get('[data-testid=partner-credit-limit]').text()).toContain('1,500,000');
        expect(wrapper.get('[data-testid=partner-credit-term]').text()).toContain('21');
    });

    it('shows a not-set state for a null figure, not zero', async () => {
        api.fetch.mockResolvedValue({ amount: null, termDays: null });
        const wrapper = await render();
        expect(wrapper.get('[data-testid=partner-credit-limit]').text()).toBe('Not set');
        expect(wrapper.get('[data-testid=partner-credit-term]').text()).toBe('Not set');
    });

    it('treats a zero limit as a set figure', async () => {
        api.fetch.mockResolvedValue({ amount: '0.00', termDays: 0 });
        const wrapper = await render();
        expect(wrapper.get('[data-testid=partner-credit-limit]').text()).not.toBe('Not set');
        expect(wrapper.get('[data-testid=partner-credit-term]').text()).not.toBe('Not set');
    });

    it('offers no way to edit the figures in place: the change buttons stay disabled', async () => {
        api.fetch.mockResolvedValue({ amount: '10.00', termDays: 5 });
        const wrapper = await render();
        const buttons = wrapper.findAll('button');
        expect(buttons).toHaveLength(3);
        for (const b of buttons) expect(b.attributes('disabled')).toBeDefined();
        expect(wrapper.find('input').exists()).toBe(false);
    });

    it('marks a partner without figures as limit not set and the missing aggregates as in development', async () => {
        api.fetch.mockResolvedValue({ amount: null, termDays: null });
        const wrapper = await render();
        expect(wrapper.get('[data-testid=partner-credit-state]').text()).toBe('Limit not set');
        for (const key of ['used', 'available', 'overdue', 'percent', 'basis'])
            expect(wrapper.get(`[data-testid=partner-credit-${key}]`).text()).toContain(
                'In development',
            );
    });

    it('shows a retry state when the figures cannot load', async () => {
        api.fetch.mockRejectedValue(new Error('boom'));
        const wrapper = await render();
        expect(wrapper.find('[data-testid=partner-credit-limit]').exists()).toBe(false);
        expect(wrapper.text()).toContain('could not load');
    });

    it('shows no state badge and describes the disabled buttons when only the term is set', async () => {
        api.fetch.mockResolvedValue({ amount: null, termDays: 14 });
        const wrapper = await render();
        expect(wrapper.find('[data-testid=partner-credit-state]').exists()).toBe(false);
        for (const b of wrapper.findAll('button'))
            expect(b.attributes('title')).toBe(
                'Partner-level credit change requests are in development',
            );
    });

    it('has the same credit keys in both languages', () => {
        expect(Object.keys(ruPartners.credit).sort()).toEqual(
            Object.keys(enPartners.credit).sort(),
        );
    });
});
