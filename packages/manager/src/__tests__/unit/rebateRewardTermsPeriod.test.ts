// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import enGrowth from '../../i18n/en/rebateGrowth';
import ruGrowth from '../../i18n/ru/rebateGrowth';
import RebateRewardTerms from '../../components/commercial-terms/RebateRewardTerms.vue';

vi.mock('../../components/partners/PartnerRebateScale.vue', () => ({
    default: { render: () => null },
}));

function text(locale: 'en' | 'ru', basePeriod: string): string {
    const i18n = createI18n({
        legacy: false,
        locale,
        messages: { en: { rebateGrowth: enGrowth }, ru: { rebateGrowth: ruGrowth } } as never,
    });
    return mount(RebateRewardTerms, {
        props: {
            scale: [],
            assortment: null,
            growth: { basePeriod, minimumBase: null },
            currency: 'RUB',
            currentStep: null,
        } as never,
        global: { plugins: [i18n] },
    }).text();
}

describe('growth terms base period', () => {
    it('names a known base period from the catalogue', () => {
        expect(text('en', 'year-before')).toContain('The same interval a year earlier');
    });

    it('names an unknown base period neutrally and never prints a catalogue key', () => {
        expect(text('en', 'year')).toContain('The earlier interval');
        expect(text('ru', 'year')).toContain('Более ранний интервал');
        expect(text('en', 'year')).not.toContain('rebateGrowth.');
    });
});
