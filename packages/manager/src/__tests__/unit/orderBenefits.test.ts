// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { i18n, setLocale } from '../../i18n';
import OrderBenefits from '../../components/order-detail/OrderBenefits.vue';
import enBenefits from '../../i18n/en/orderBenefits';
import ruBenefits from '../../i18n/ru/orderBenefits';

const lines = [{ id: '5', name: 'Bolt M8' }];

async function render(
    props: Record<string, unknown>,
    locale: 'en' | 'ru' = 'en',
): Promise<ReturnType<typeof mount>> {
    await setLocale(locale);
    return mount(OrderBenefits, {
        props: { lines, ...props } as never,
        global: { plugins: [i18n] },
    });
}

describe('order benefits block', () => {
    it('lists the applied benefits with their source and the next step with the line name', async () => {
        const wrapper = await render({
            failed: false,
            benefits: {
                applied: [
                    {
                        sourceKind: 'personal',
                        sourceNumber: '12',
                        sourceTitle: 'Spring terms',
                        percent: 5,
                        lineCount: 2,
                    },
                    {
                        sourceKind: 'volume',
                        sourceNumber: null,
                        sourceTitle: null,
                        percent: 2.5,
                        lineCount: 1,
                    },
                ],
                next: [{ orderLineId: '5', addQuantity: 20, percent: 7 }],
            },
        });
        const text = wrapper.text();
        expect(text).toContain('Personal discount −5%');
        expect(text).toContain('Spring terms');
        expect(text).toContain('2 lines');
        expect(text).toContain('Volume discount −2.5%');
        expect(text).toContain('Add 20 pcs. of Bolt M8 to get −7% on this item');
    });

    it('is hidden when nothing applies, says so on a failed read, and is translated', async () => {
        const empty = await render({ failed: false, benefits: { applied: [], next: [] } });
        expect(empty.find('[data-testid=order-benefits]').exists()).toBe(false);
        const failed = await render({ failed: true, benefits: null });
        expect(failed.find('[data-testid=order-benefits-failed]').exists()).toBe(true);
        const ru = await render(
            {
                failed: false,
                benefits: {
                    applied: [
                        {
                            sourceKind: 'promo',
                            sourceNumber: null,
                            sourceTitle: null,
                            percent: 2.5,
                            lineCount: 3,
                        },
                    ],
                    next: [],
                },
            },
            'ru',
        );
        expect(ru.text()).toContain('Акция −2,5%');
        expect(ru.text()).toContain('3 позиции');
        expect(Object.keys(ruBenefits.kind).sort()).toEqual(Object.keys(enBenefits.kind).sort());
    });
});
