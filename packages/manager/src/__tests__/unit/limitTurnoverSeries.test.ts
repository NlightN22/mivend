// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';

import { i18n } from '../../i18n';
import LimitTurnoverSeries from '../../components/contracts/limit/LimitTurnoverSeries.vue';

const months = Array.from({ length: 12 }, (_, i) => ({
    month: `2026-${String(i + 1).padStart(2, '0')}-01`,
    amount: i === 11 ? 5000 : i === 5 ? 2500 : 0,
}));

describe('LimitTurnoverSeries', () => {
    it('draws 12 bars scaled to the largest month with a text list of the same values', () => {
        const wrapper = mount(LimitTurnoverSeries, {
            props: { series: months, currency: 'RUB' },
            global: { plugins: [i18n] },
        });
        const fills = wrapper.findAll('.series__fill');
        expect(fills).toHaveLength(12);
        expect(fills[11].attributes('style')).toContain('height: 100%');
        expect(fills[5].attributes('style')).toContain('height: 50%');
        expect(fills[0].attributes('style')).toContain('height: 0%');
        expect(wrapper.findAll('.series__text li')).toHaveLength(12);
    });

    it('says the series is unavailable instead of drawing zeros when it is null', () => {
        const wrapper = mount(LimitTurnoverSeries, {
            props: { series: null, currency: 'RUB' },
            global: { plugins: [i18n] },
        });
        expect(wrapper.find('.series__fill').exists()).toBe(false);
        expect(wrapper.get('[data-testid="picture-series-empty"]').text()).toBe(
            i18n.global.t('contracts.limit.picture.seriesUnavailable'),
        );
    });
});
