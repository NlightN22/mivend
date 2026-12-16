// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import enBonuses from '../../i18n/en/bonuses';
import ruBonuses from '../../i18n/ru/bonuses';
import BonusAgreementCard from '../../pages/bonuses/BonusAgreementCard.vue';
import type { BonusCard } from '../../pages/bonuses/useBonuses';

const agreement = {
    uuid: 'a1',
    number: '1',
    status: 'active',
    currency: 'RUB',
    periodFrom: '2026-01-01T00:00:00.000Z',
    periodTo: '2026-12-31T00:00:00.000Z',
    settlementInterval: 'year',
    metric: 'turnover',
    assortment: null,
    growth: null,
    scale: [{ threshold: 0, ratePercent: 1 }],
    limitAmount: null,
    goalAmount: null,
};
const progress = (forecastBonusAmount: number | null, forecastTurnover: number | null) => ({
    ratePercent: 1,
    currentStep: 0,
    nextStep: null,
    nextThreshold: null,
    nextRatePercent: null,
    factAmount: 100,
    missingToNext: null,
    goalPercent: null,
    amountIfEndedNow: 1,
    amountAtGoal: null,
    forecastTurnover,
    forecastBonusAmount,
    dataDate: '2026-06-01T00:00:00.000Z',
    assortment: null,
});

function mountCard(
    locale: 'en' | 'ru',
    forecast: ReturnType<typeof progress>,
    terms: object = agreement,
) {
    const i18n = createI18n({
        legacy: false,
        locale,
        messages: { en: enBonuses, ru: ruBonuses } as never,
    });
    const card = { agreement: terms, progress: forecast, settlements: [] } as unknown as BonusCard;
    const wrapper = mount(BonusAgreementCard, {
        props: { card },
        global: { plugins: [i18n] },
    });
    return wrapper;
}

const text = (locale: 'en' | 'ru', forecast: ReturnType<typeof progress>): string =>
    mountCard(locale, forecast).get('[data-testid=bonus-forecast]').text();

describe('client bonus forecast', () => {
    it('labels the figure as a conditional forecast, never an expected bonus', () => {
        const en = text('en', progress(4776200, 90000000));
        expect(en).toContain('Conditional forecast');
        expect(en).not.toMatch(/expected/i);
        expect(text('ru', progress(4776200, 90000000))).toContain('Условный прогноз');
    });

    it('says the forecast appears later when there is none, not zero', () => {
        expect(text('en', progress(null, null))).toContain('appears later');
        expect(text('ru', progress(null, null))).toContain('появится позже');
    });

    it('shows no forecast block for a growth agreement, which has no forecast', () => {
        const growth = { ...agreement, growth: { basePeriod: 'year', minimumBase: null } };
        for (const locale of ['en', 'ru'] as const) {
            const wrapper = mountCard(locale, progress(null, null), growth);
            expect(wrapper.find('[data-testid=bonus-forecast]').exists()).toBe(false);
        }
    });
});
