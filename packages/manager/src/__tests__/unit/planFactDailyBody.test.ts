// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanFactDaily } from '../../api/planFactDaily';
import { i18n, setLocale } from '../../i18n';
import enPlanFact from '../../i18n/en/planFactDaily';
import ruPlanFact from '../../i18n/ru/planFactDaily';
import PlanFactDailyBody from '../../components/plan-fact-daily/PlanFactDailyBody.vue';

const keys = (value: unknown, prefix = ''): string[] =>
    typeof value !== 'object' || value === null
        ? [prefix]
        : Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));

const ok: PlanFactDaily = {
    state: 'OK',
    month: '2027-01',
    asOf: '2027-01-02',
    lineId: '1',
    plan: 3_100_000,
    fact: 200_000,
    lines: [],
    days: [
        { day: '2027-01-01', cumulative: 120_000 },
        { day: '2027-01-02', cumulative: 200_000 },
    ],
};

const mountBody = (card: PlanFactDaily | null, failed = false): ReturnType<typeof mount> =>
    mount(PlanFactDailyBody, {
        props: { card, loading: false, failed },
        global: { plugins: [i18n] },
    });

beforeEach(async () => {
    vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    await setLocale('en');
});

describe('PlanFactDailyBody', () => {
    it('draws the chart with the plan and fact figures', () => {
        const wrapper = mountBody(ok);
        expect(wrapper.find('svg').exists()).toBe(true);
        expect(wrapper.text()).toContain('Plan of the month');
        expect(wrapper.text()).toContain('6.45 % of the plan');
    });

    it.each(['NO_PLAN', 'FORBIDDEN', 'UNSUPPORTED', 'HIDDEN', 'UNAVAILABLE'])(
        'names the %s state in plain text and draws no chart',
        async state => {
            for (const locale of ['en', 'ru'] as const) {
                await setLocale(locale);
                const wrapper = mountBody({ ...ok, state, fact: null, days: [] });
                expect(wrapper.find('svg').exists()).toBe(false);
                const catalogue = locale === 'en' ? enPlanFact : ruPlanFact;
                expect(wrapper.get('[data-testid="plan-fact-daily-state"]').text()).toBe(
                    catalogue.state[state as keyof typeof catalogue.state],
                );
            }
        },
    );

    it('says when the request failed', () => {
        expect(mountBody(null, true).text()).toContain('could not be loaded');
    });

    it('has the same keys in en and ru', () => {
        expect(keys(ruPlanFact).sort()).toEqual(keys(enPlanFact).sort());
    });
});
