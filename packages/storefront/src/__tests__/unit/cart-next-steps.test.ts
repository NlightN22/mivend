// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import en from '../../i18n/en/cart';
import AppliedBenefits from '../../components/AppliedBenefits.vue';
import { nextBenefitText } from '../../utils/nextBenefitText';

const t = (key: string, params: Record<string, unknown>): string =>
    `${key}|${JSON.stringify(params)}`;

describe('nextBenefitText', () => {
    it('asks for pieces without a sales unit', () => {
        expect(nextBenefitText({ addQuantity: 12, percent: 5 }, null, t)).toBe(
            'benefits.addPieces|{"qty":"12","percent":5}',
        );
    });

    it('rounds up to whole packs so the threshold is still reached', () => {
        const text = nextBenefitText(
            { addQuantity: 25, percent: 5 },
            { name: 'box', ratio: 10, packStep: 1 },
            t,
        );
        expect(text).toContain('"qty":"3"');
        expect(text).toContain('"unit":"box"');
    });
});

describe('AppliedBenefits with next steps', () => {
    const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { benefits: en.benefits } } as never,
    });
    const mountIt = (props: object) =>
        mount(AppliedBenefits, { props: { benefits: [], ...props }, global: { plugins: [i18n] } });

    it('shows the cart title, the applied benefits and the next steps of the lines', () => {
        const wrapper = mountIt({
            title: 'Promotions for your order',
            benefits: [{ sourceKind: 'volume', percent: 8, lineCount: 2 }],
            nextSteps: [{ id: 'l1', line: 'Bolt M8', text: 'Add 3 box to get -10%' }],
        });
        expect(wrapper.text()).toContain('Promotions for your order');
        expect(wrapper.text()).toContain('Volume discount');
        expect(wrapper.get('[data-testid="next-steps"]').text()).toContain('Bolt M8');
        expect(wrapper.get('[data-testid="next-steps"]').text()).toContain('Add 3 box');
    });

    it('shows only next steps when nothing applies yet, and nothing when both are empty', () => {
        expect(
            mountIt({ nextSteps: [{ id: 'l1', line: 'Bolt', text: 'Add 3' }] })
                .find('[data-testid="next-steps"]')
                .exists(),
        ).toBe(true);
        expect(mountIt({ nextSteps: [] }).find('[data-testid="applied-benefits"]').exists()).toBe(
            false,
        );
    });
});
