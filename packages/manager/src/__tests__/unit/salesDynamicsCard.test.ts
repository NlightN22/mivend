// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeParts, dynamicsWindow } from '../../api/salesDynamics';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ fetchSalesDynamics: vi.fn() }));
vi.mock('../../api/salesDynamics', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesDynamics')>()),
    fetchSalesDynamics: api.fetchSalesDynamics,
}));
vi.mock('../../api/territoryProduct', () => ({ searchBrands: vi.fn().mockResolvedValue([]) }));

import SalesDynamicsCard from '../../components/sales-dynamics/SalesDynamicsCard.vue';
import SalesByMonthCard from '../../components/dashboard/SalesByMonthCard.vue';

const change = (delta: string, percent: string | null): object => ({
    amount: '100.00',
    delta,
    percent,
});
const card = (over: object = {}): object => ({
    state: 'OK',
    months: ['2026-11-01', '2026-12-01'],
    lineBasis: false,
    partiallyVisible: false,
    unresolvedCurrencies: [],
    currencies: [
        {
            currency: 'RUB',
            series: [{ key: 'total', label: 'Total', values: ['10.00', '0.00'] }],
            tile: {
                amount: '1200.00',
                previous: change('200.00', '20.00'),
                yearAgo: change('1200.00', null),
            },
        },
    ],
    ...over,
});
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

describe('dynamics helpers', () => {
    it('asks for the last 24 whole months, the current business month included', () => {
        expect(dynamicsWindow(new Date('2027-01-15T10:00:00Z'))).toEqual({
            from: '2025-02-01T00:00:00.000Z',
            to: '2027-02-01T00:00:00.000Z',
        });
    });

    it('keeps an empty percent as null, never as zero', () => {
        expect(changeParts({ delta: '5.00', percent: null })).toEqual({ delta: 5, percent: null });
        expect(changeParts({ delta: '5.00', percent: '0.00' }).percent).toBe(0);
    });
});

const months24 = Array.from({ length: 24 }, (_, i) =>
    new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10),
);
const rub = (tile: object | null, months = months24): object => ({
    currency: 'RUB',
    series: [{ key: 'total', label: '', values: months.map(() => '10.00') }],
    tile,
});

describe('SalesDynamicsCard', () => {
    it('shows the KPI, badge and deltas; a zero base says new turnover instead of a percent', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card());
        const wrapper = await mountPanel();
        const kpi = wrapper.get('[data-testid="sales-dynamics-tile"]').text();
        expect(kpi).toContain('Current month');
        expect(kpi).toContain('₽1,200');
        expect(wrapper.get('[data-testid="sales-dynamics-badge"]').text()).toBe('+20 %');
        expect(kpi).toContain('Against last month');
        expect(kpi).toContain('+₽200 · +20 %');
        expect(kpi).toContain('Against last year');
        expect(kpi).toContain('New turnover');
        expect(kpi).not.toContain('Infinity');
        expect(wrapper.text()).toContain('Net sales (by documents, with VAT)');
        expect(wrapper.find('svg').exists()).toBe(true);
    });

    it('shows new turnover instead of the badge when the month-ago base is empty', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({
                currencies: [
                    rub({
                        amount: '50.00',
                        previous: change('50.00', null),
                        yearAgo: change('5.00', '10.00'),
                    }),
                ],
            }),
        );
        const wrapper = await mountPanel();
        expect(wrapper.get('[data-testid="sales-dynamics-badge"]').text()).toBe('New turnover');
    });

    it('colours a rise and a fall with the positive and negative roles', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({
                currencies: [
                    rub({
                        amount: '50.00',
                        previous: change('-5.00', '-9.00'),
                        yearAgo: change('5.00', '10.00'),
                    }),
                ],
            }),
        );
        const wrapper = await mountPanel();
        expect(wrapper.get('[data-testid="sales-dynamics-badge"]').classes()).toContain(
            'sd-kpi--down',
        );
        const dd = wrapper.findAll('.sd-kpi__delta dd');
        expect(dd[0].classes()).toContain('sd-kpi--down');
        expect(dd[1].classes()).toContain('sd-kpi--up');
    });

    it('writes the KPI in Russian with the ruble sign and names the compared days', async () => {
        await setLocale('ru');
        api.fetchSalesDynamics.mockResolvedValue(
            card({
                months: ['2026-12-01', '2027-01-01'],
                currencies: [
                    rub(
                        {
                            amount: '19527.00',
                            windowDays: 14,
                            previous: change('13516.00', '224.85'),
                            yearAgo: change('19527.00', null),
                        },
                        ['2026-12-01', '2027-01-01'],
                    ),
                ],
            }),
        );
        const wrapper = await mountPanel();
        const kpi = wrapper.get('[data-testid="sales-dynamics-tile"]').text().replace(/\s+/g, ' ');
        expect(kpi).toMatch(/19 527 ₽/);
        expect(kpi).toContain('Текущий месяц');
        expect(wrapper.get('[data-testid="sales-dynamics-window"]').text()).toBe('за 1–14 января');
        const deltas = wrapper.findAll('.sd-kpi__delta').map(d => d.text().replace(/\s+/g, ' '));
        expect(deltas).toEqual([
            'К прошлому месяцу+13 516 ₽ · +225 %',
            'К прошлому годуНовый оборот',
        ]);
        expect(wrapper.text()).not.toContain('RUB');
    });

    it('names the compared days in English and shows none for a whole month', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({
                months: ['2026-12-01', '2027-01-01'],
                currencies: [
                    rub(
                        {
                            amount: '1.00',
                            windowDays: 14,
                            previous: change('1.00', null),
                            yearAgo: change('1.00', null),
                        },
                        ['2026-12-01', '2027-01-01'],
                    ),
                ],
            }),
        );
        expect((await mountPanel()).get('[data-testid="sales-dynamics-window"]').text()).toBe(
            'Jan 1-14',
        );
        api.fetchSalesDynamics.mockResolvedValue(card());
        expect((await mountPanel()).find('[data-testid="sales-dynamics-window"]').exists()).toBe(
            false,
        );
    });

    it('draws 12 of 24 months by default and switches to 6 without a new request', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({ months: months24, currencies: [rub(null)] }),
        );
        const wrapper = await mountPanel();
        expect(wrapper.findAll('tbody tr')).toHaveLength(12);
        expect(wrapper.find('.mv-area-chart__comparison').exists()).toBe(true);
        expect(wrapper.findAll('.mv-area-legend li').map(li => li.text())).toEqual([
            '2026',
            '2025',
        ]);
        await wrapper.get('select').setValue('6');
        expect(wrapper.findAll('tbody tr')).toHaveLength(6);
        expect(api.fetchSalesDynamics).toHaveBeenCalledTimes(1);
    });

    it('offers only 6 and 12 months and all brands by default', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card());
        const wrapper = await mountPanel();
        expect(wrapper.findAll('select option').map(o => o.text())).toEqual([
            '6 months',
            '12 months',
        ]);
        expect(wrapper.text()).toContain('All brands');
    });

    it('says the lines are the sum of the selected brands in the legend', async () => {
        api.fetchSalesDynamics.mockResolvedValue(
            card({ lineBasis: true, months: months24, currencies: [rub(null)] }),
        );
        const wrapper = await mountPanel();
        expect(wrapper.findAll('.mv-area-legend li').map(li => li.text())).toEqual([
            '2026, sum of the selected brands',
            '2025, sum of the selected brands',
        ]);
        expect(wrapper.text()).toContain('Revenue without VAT net of returns');
    });

    it('tells a partial view, in Russian too', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card({ partiallyVisible: true }));
        await setLocale('ru');
        const wrapper = await mountPanel();
        expect(wrapper.text()).toContain('вне вашей видимости');
    });

    it('shows a state notice instead of figures and never a zero chart', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card({ state: 'TOO_LARGE', currencies: [] }));
        const wrapper = await mountPanel();
        expect(wrapper.text()).toContain('Too many counterparties');
        expect(wrapper.find('svg').exists()).toBe(false);
    });

    it('shows the unavailable notice when the read fails', async () => {
        api.fetchSalesDynamics.mockRejectedValue(new Error('down'));
        const wrapper = await mountPanel();
        expect(wrapper.text()).toContain('does not answer');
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
