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
    it('asks for the last 24 whole UTC months, the current one included', () => {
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

describe('SalesDynamicsCard', () => {
    it('shows the tile with "no base" for an empty comparison and the document caption', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card());
        const wrapper = await mountPanel();
        expect(wrapper.get('[data-testid="sales-dynamics-tile"]').text()).toContain('no base');
        expect(wrapper.get('[data-testid="sales-dynamics-tile"]').text()).toContain('+20');
        expect(wrapper.text()).toContain('Net sales (by documents, with VAT)');
        expect(wrapper.find('svg').exists()).toBe(true);
    });

    it('writes the tile in plain words, one line each, and money with the currency sign in Russian', async () => {
        await setLocale('ru');
        api.fetchSalesDynamics.mockResolvedValue(
            card({
                currencies: [
                    {
                        currency: 'RUB',
                        series: [{ key: 'total', label: '', values: ['10.00', '0.00'] }],
                        tile: {
                            amount: '19527.00',
                            previous: change('13516.00', '224.85'),
                            yearAgo: change('19527.00', null),
                        },
                    },
                ],
            }),
        );
        const wrapper = await mountPanel();
        const rows = wrapper.findAll('[data-testid="sales-dynamics-tile"] > div');
        expect(
            rows.map(r => `${r.get('dt').text()} ${r.get('dd').text().replace(/\s+/g, ' ')}`),
        ).toEqual([
            expect.stringMatching(/^Текущий месяц 19\s527 ₽$/),
            expect.stringMatching(/^К прошлому месяцу \+13\s516 ₽ · \+225 %$/),
            'К тому же месяцу год назад нет базы',
        ]);
        expect(wrapper.text()).not.toContain('RUB');
        expect(wrapper.text()).toContain('Чистые продажи по месяцам, ₽');
        expect(wrapper.text()).toContain('Последние 12 месяцев');
        expect(wrapper.text()).toContain('Те же месяцы год назад');
    });

    it('writes the same tile in English with the dollar-style money format', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card());
        const wrapper = await mountPanel();
        const text = wrapper.get('[data-testid="sales-dynamics-tile"]').text();
        expect(text).toContain('Current month');
        expect(text).toContain('Against last month');
        expect(text).toContain('Against the same month a year ago');
        expect(text).toContain('₽1,200');
        expect(text).not.toContain('RUB');
    });

    it('draws the last 12 of 24 months with the year-ago and trend lines', async () => {
        const months = Array.from({ length: 24 }, (_, i) =>
            new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10),
        );
        api.fetchSalesDynamics.mockResolvedValue(
            card({
                months,
                currencies: [
                    {
                        currency: 'RUB',
                        series: [{ key: 'total', label: '', values: months.map(() => '10.00') }],
                        tile: null,
                    },
                ],
            }),
        );
        const wrapper = await mountPanel();
        expect(wrapper.findAll('svg rect')).toHaveLength(12);
        expect(wrapper.find('.mv-trend-chart__overlay--comparison').exists()).toBe(true);
        expect(wrapper.find('.mv-trend-chart__overlay--trend').exists()).toBe(true);
    });

    it('says the brand split is line revenue without VAT', async () => {
        api.fetchSalesDynamics.mockResolvedValue(card({ lineBasis: true }));
        const wrapper = await mountPanel();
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
        expect(wrapper.text()).toContain('Sales by month, last 12 months');
        expect(wrapper.find('svg').exists()).toBe(true);
        expect(wrapper.text()).toContain(i18n.global.t('dashboardParts.page.salesByMonthPartial'));
    });

    it.each(['TOO_LARGE', 'UNAVAILABLE', 'NOT_CONFIGURED'])(
        'shows a notice for %s',
        async state => {
            api.fetchSalesDynamics.mockResolvedValue(card({ state, currencies: [] }));
            const wrapper = await mountOwn();
            expect(wrapper.find('svg').exists()).toBe(false);
            expect(wrapper.text()).not.toContain(
                i18n.global.t('dashboardParts.page.salesByMonthPartial'),
            );
            expect(wrapper.text()).toContain(i18n.global.t(`salesDynamics.state.${state}`));
        },
    );

    it('shows a notice when the request fails', async () => {
        api.fetchSalesDynamics.mockRejectedValue(new Error('x'));
        const wrapper = await mountOwn();
        expect(wrapper.text()).toContain(i18n.global.t('salesDynamics.state.UNAVAILABLE'));
    });
});
