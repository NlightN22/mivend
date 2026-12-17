// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import enBonuses from '../../i18n/en/bonuses';
import ruBonuses from '../../i18n/ru/bonuses';
import BonusAgreementCard from '../../pages/bonuses/BonusAgreementCard.vue';
import type { BonusCard } from '../../pages/bonuses/useBonuses';

const growthAgreement = {
    uuid: 'g1',
    number: '2',
    status: 'active',
    currency: 'RUB',
    periodFrom: '2026-01-01T00:00:00.000Z',
    periodTo: '2026-12-31T00:00:00.000Z',
    settlementInterval: 'year',
    metric: 'growth',
    assortment: null,
    growth: { basePeriod: 'year-before', minimumBase: null },
    scale: [{ threshold: 5, ratePercent: 1.5 }],
    limitAmount: null,
    goalAmount: null,
};
const progress = (growth: object) => ({
    ratePercent: 0,
    currentStep: null,
    nextStep: 0,
    nextThreshold: 840000000,
    nextRatePercent: 1.5,
    factAmount: 120000000,
    missingToNext: 720000000,
    goalPercent: null,
    amountIfEndedNow: 135000,
    amountAtGoal: null,
    forecastTurnover: null,
    forecastBonusAmount: null,
    dataDate: '2026-06-01T00:00:00.000Z',
    assortment: null,
    growth,
});

const textOf = (growth: object): string => {
    const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: enBonuses, ru: ruBonuses } as never,
    });
    const card = {
        agreement: growthAgreement,
        progress: progress(growth),
        settlements: [],
    } as unknown as BonusCard;
    return mount(BonusAgreementCard, { props: { card }, global: { plugins: [i18n] } }).text();
};

describe('growth agreement figures on the client card', () => {
    it('shows no next-step rate, distance or bonus-if-ended while the base is not fixed', () => {
        for (const state of ['unknown', 'no-base']) {
            const text = textOf({ state, growthPercent: null, base: null });
            expect(text).not.toMatch(/rate at the next step|to the next step/i);
            expect(text).not.toMatch(/if the period ended now/i);
        }
    });

    it('shows them once the base is fixed', () => {
        const base = {
            base: 80000000,
            minimumBase: null,
            effective: 80000000,
            baseFrom: '2025-01-01',
            baseTo: '2025-12-31',
            basePeriod: 'year-before',
            dataDate: '2026-01-05T00:00:00.000Z',
            source: 'sales',
        };
        expect(textOf({ state: 'fixed', growthPercent: 12.5, base })).toMatch(
            /if the period ended now/i,
        );
    });

    it('names an unknown base period neutrally and never prints a catalogue key', () => {
        growthAgreement.growth = { basePeriod: 'year', minimumBase: null };
        try {
            const text = textOf({ state: 'unknown', growthPercent: null, base: null });
            expect(text).toContain('the earlier interval');
            expect(text).not.toContain('bonuses.growth');
        } finally {
            growthAgreement.growth = { basePeriod: 'year-before', minimumBase: null };
        }
    });

    it('shows the rate now only once the base is fixed', () => {
        expect(textOf({ state: 'unknown', growthPercent: null, base: null })).not.toMatch(
            /rate now/i,
        );
        const base = {
            base: 80000000,
            minimumBase: null,
            effective: 80000000,
            baseFrom: '2025-01-01',
            baseTo: '2025-12-31',
            basePeriod: 'year-before',
            dataDate: '2026-01-05T00:00:00.000Z',
            source: 'sales',
        };
        expect(textOf({ state: 'fixed', growthPercent: 12.5, base })).toMatch(/rate now: 0%/i);
    });
});
