// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { i18n, setLocale } from '../../i18n';
import OrderPriceNotes from '../../components/order-detail/OrderPriceNotes.vue';
import { benefitSources } from '../../composables/useOrderPriceSteps';

const applied = (sourceKind: string, sourceTitle: string | null, sourceNumber: string | null) => ({
    sourceKind,
    sourceTitle,
    sourceNumber,
    percent: 5,
    lineCount: 1,
});

describe('order benefits in the totals', () => {
    it('names the source of each price step once and leaves unnamed ones out', () => {
        expect(
            benefitSources([
                applied('personal', 'Spring terms', '12'),
                applied('promo', null, '7'),
                applied('marketing', 'Spring sale', null),
                applied('volume', null, null),
                applied('list', 'Base list', null),
            ]),
        ).toEqual({ 'special-terms': 'Spring terms', marketing: '№ 7, Spring sale' });
    });

    it('shows the next step with the line name and a failed read, in both languages', async () => {
        const props = {
            gaps: [],
            failed: false,
            benefitsFailed: true,
            next: [{ orderLineId: '5', addQuantity: 20, percent: 7 }],
            secured: [{ orderLineId: '5', orderedQuantity: 30, securedQuantity: 10 }],
            lines: [{ id: '5', name: 'Bolt M8' }],
        };
        await setLocale('en');
        const en = mount(OrderPriceNotes, { props, global: { plugins: [i18n] } });
        expect(en.text()).toContain('Add 20 pcs. of Bolt M8 to get −7% on this item');
        expect(en.text()).toContain('Bolt M8: ordered 30 pcs., in stock or reserved 10 pcs.');
        await setLocale('ru');
        const ru = mount(OrderPriceNotes, { props, global: { plugins: [i18n] } });
        expect(ru.text()).toContain('Bolt M8');
        expect(ru.text()).not.toContain('orderBenefits.');
    });
});
