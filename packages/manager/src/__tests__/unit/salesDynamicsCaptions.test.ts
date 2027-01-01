// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ fetchSalesDynamics: vi.fn() }));
vi.mock('../../api/salesDynamics', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesDynamics')>()),
    fetchSalesDynamics: api.fetchSalesDynamics,
}));
vi.mock('../../api/territoryProduct', () => ({ searchBrands: vi.fn().mockResolvedValue([]) }));

import SalesDynamicsCard from '../../components/sales-dynamics/SalesDynamicsCard.vue';
import SalesByMonthCard from '../../components/dashboard/SalesByMonthCard.vue';
import { card, change, months24, rub } from './salesDynamicsFixtures';

const mountPanel = async (): Promise<ReturnType<typeof mount>> => {
    const wrapper = mount(SalesDynamicsCard, {
        props: { subject: 'partner', id: '5' },
        global: { plugins: [i18n] },
    });
    await flushPromises();
    return wrapper;
};

beforeEach(async () => {
    vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    await setLocale('en');
    api.fetchSalesDynamics.mockReset();
});

describe('the month-to-date tile edges', () => {
    const pair = ['2026-12-01', '2027-01-01'];
    const tile = (over: object): object => ({
        amount: '10.00',
        windowDays: 13,
        previous: change('1.00', '10.00'),
        yearAgo: change('1.00', '10.00'),
        ...over,
    });

    it('says there is no data yet on the first day, in place of the figures', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({ months: pair, currencies: [rub(tile({ windowDays: 0 }), pair)] }),
        );
        const wrapper = await mountPanel();
        expect(wrapper.get('[data-testid="sales-dynamics-tile"]').text()).toBe(
            'No data yet for this month',
        );
        expect(wrapper.find('[data-testid="sales-dynamics-badge"]').exists()).toBe(false);
        expect(wrapper.find('svg').exists()).toBe(true);
        await setLocale('ru');
        expect((await mountPanel()).get('[data-testid="sales-dynamics-tile"]').text()).toBe(
            'Пока нет данных за этот месяц',
        );
    });

    it('names the complete days that were compared', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({ months: pair, currencies: [rub(tile({ windowDays: 13 }), pair)] }),
        );
        await setLocale('ru');
        expect((await mountPanel()).get('[data-testid="sales-dynamics-window"]').text()).toBe(
            'за 1–13 января',
        );
    });

    it('says in one line under a delta when that compared month is shorter', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({
                months: pair,
                currencies: [rub(tile({ windowDays: 30, previousDays: 28 }), pair)],
            }),
        );
        const wrapper = await mountPanel();
        const caps = wrapper.findAll('[data-testid="sales-dynamics-capped"]');
        expect(caps.map(c => c.text())).toEqual(['28 days only, that month is shorter']);
        await setLocale('ru');
        const ru = await mountPanel();
        expect(ru.get('[data-testid="sales-dynamics-capped"]').text()).toBe(
            'за 28 дн., в том месяце их меньше',
        );
    });
});

describe('the current month caption', () => {
    const live = (): object => {
        const now = new Date();
        const months = Array.from({ length: 24 }, (_, i) =>
            new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 23 + i, 1))
                .toISOString()
                .slice(0, 10),
        );
        return card({ months, currencies: [rub(null, months)] });
    };

    it.each(['counterparty', 'contract', 'partner', 'own'] as const)(
        'is on the %s card while the last month is the current one',
        async subject => {
            api.fetchSalesDynamics.mockResolvedValue(live());
            const wrapper = mount(SalesDynamicsCard, {
                props: { subject, id: '5' },
                global: { plugins: [i18n] },
            });
            await flushPromises();
            expect(wrapper.get('[data-testid="sales-dynamics-incomplete"]').text()).toBe(
                'The last month is the current one and is not complete yet.',
            );
        },
    );

    it('is on the dashboard panel too, in Russian', async () => {
        await setLocale('ru');
        api.fetchSalesDynamics.mockResolvedValue(live());
        const wrapper = mount(SalesByMonthCard, { global: { plugins: [i18n] } });
        await flushPromises();
        expect(wrapper.get('[data-testid="sales-dynamics-incomplete"]').text()).toBe(
            'Последний месяц текущий и ещё не закончен.',
        );
    });

    it('is absent when the window ends before the current month', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({ months: months24, currencies: [rub(null)] }),
        );
        const wrapper = await mountPanel();
        expect(wrapper.find('[data-testid="sales-dynamics-incomplete"]').exists()).toBe(false);
    });
});

describe('SalesByMonthCard', () => {
    const mountOwn = async (): Promise<ReturnType<typeof mount>> => {
        const wrapper = mount(SalesByMonthCard, { global: { plugins: [i18n] } });
        await flushPromises();
        return wrapper;
    };

    it('reads the own scope without a brand split and draws the chart', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card());
        const wrapper = await mountOwn();
        expect(api.fetchSalesDynamics).toHaveBeenCalledWith('own', '', []);
        expect(wrapper.text()).toContain('Sales dynamics');
        expect(wrapper.find('svg').exists()).toBe(true);
        expect(wrapper.find('select').exists()).toBe(true);
        expect(wrapper.text()).not.toContain('All brands');
    });

    it.each(['TOO_LARGE', 'UNAVAILABLE', 'NOT_CONFIGURED'])(
        'shows a notice for %s',
        async state => {
            api.fetchSalesDynamics.mockResolvedValue(card({ state, currencies: [] }));
            const wrapper = await mountOwn();
            expect(wrapper.find('svg').exists()).toBe(false);
            expect(wrapper.text()).toContain(i18n.global.t(`salesDynamics.state.${state}`));
        },
    );

    it('shows a notice when the request fails', async () => {
        api.fetchSalesDynamics.mockRejectedValue(new Error('x'));
        const wrapper = await mountOwn();
        expect(wrapper.text()).toContain(i18n.global.t('salesDynamics.state.UNAVAILABLE'));
    });
});
