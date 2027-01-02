// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TopPartners } from '../../api/topPartners';
import { topPartnersWindow } from '../../api/topPartners';
import { buildTopPartnersSeries, shareOf } from '../../api/topPartnersSeries';
import { i18n, setLocale } from '../../i18n';
import enTop from '../../i18n/en/topPartners';
import ruTop from '../../i18n/ru/topPartners';
import TopPartnersBody from '../../components/top-partners/TopPartnersBody.vue';

vi.mock('vue-router', () => ({ RouterLink: { template: '<a><slot /></a>' } }));

const keys = (value: unknown, prefix = ''): string[] =>
    typeof value !== 'object' || value === null
        ? [prefix]
        : Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));

const months = ['2026-11-01', '2026-12-01', '2027-01-01'];
const card = (over: Partial<TopPartners> = {}): TopPartners => ({
    state: 'OK',
    months,
    partiallyVisible: false,
    unresolvedCurrencies: [],
    currencies: [
        {
            currency: 'RUB',
            totalAmount: '400.00',
            rankedCount: 7,
            rows: [
                {
                    rank: 1,
                    partnerId: '5',
                    partnerNumber: '1005',
                    partnerName: 'Alpha',
                    amount: '300.00',
                    monthly: ['100.00', '100.00', '100.00'],
                },
                {
                    rank: 2,
                    partnerId: '6',
                    partnerNumber: '1006',
                    partnerName: 'Beta',
                    amount: '100.00',
                    monthly: ['0.00', '50.00', '50.00'],
                },
            ],
        },
    ],
    ...over,
});

const mountBody = (value: TopPartners | null, failed = false): ReturnType<typeof mount> =>
    mount(TopPartnersBody, {
        props: { card: value, loading: false, failed },
        global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    });

beforeEach(async () => {
    vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    await setLocale('en');
});

describe('top partners series', () => {
    it('makes one line per ranked partner in ranking order', () => {
        const series = buildTopPartnersSeries(card().currencies[0]);
        expect(series.map(s => [s.label, s.values])).toEqual([
            ['Alpha', [100, 100, 100]],
            ['Beta', [0, 50, 50]],
        ]);
    });

    it('states the share of the ranked total and none without one', () => {
        expect(shareOf('100.00', '400.00')).toBe(25);
        expect(shareOf('100.00', '0.00')).toBe(0);
    });

    it('asks for the last 12 whole months, the current business month included', () => {
        expect(topPartnersWindow(new Date('2027-01-15T10:00:00Z'))).toEqual({
            from: '2026-02-01T00:00:00.000Z',
            to: '2027-02-01T00:00:00.000Z',
        });
    });
});

describe('TopPartnersBody', () => {
    it('draws one chart per currency and lists the ranking', () => {
        const wrapper = mountBody(card());
        expect(wrapper.findAll('[data-testid="top-partners-currency"]')).toHaveLength(1);
        expect(wrapper.find('svg').exists()).toBe(true);
        expect(wrapper.text()).toContain('Alpha');
        expect(wrapper.text()).toContain('75');
        expect(wrapper.text()).toContain('Partners with sales: 7. The chart shows the top 2.');
        expect(wrapper.text()).toContain('by the current partner of the counterparty');
    });

    it('says what the figures do not cover', () => {
        const wrapper = mountBody(card({ partiallyVisible: true, unresolvedCurrencies: ['XXX'] }));
        expect(wrapper.text()).toContain('outside your visibility');
        expect(wrapper.text()).toContain('XXX');
    });

    it('names the state in both languages and draws no chart', async () => {
        for (const locale of ['en', 'ru'] as const) {
            await setLocale(locale);
            const wrapper = mountBody(card({ state: 'TOO_LARGE', currencies: [] }));
            const catalogue = locale === 'en' ? enTop : ruTop;
            expect(wrapper.find('svg').exists()).toBe(false);
            expect(wrapper.text()).toContain(catalogue.state.TOO_LARGE);
        }
    });

    it('says so when there are no sales and when the request failed', () => {
        expect(mountBody(card({ currencies: [] })).text()).toContain('No partner sales');
        expect(mountBody(null, true).text()).toContain('does not answer');
    });

    it('has the same keys in en and ru', () => {
        expect(keys(ruTop).sort()).toEqual(keys(enTop).sort());
    });
});
