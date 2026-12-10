// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import SalesPlanRangeChanges from '../../components/sales-plans/SalesPlanRangeChanges.vue';

const panel = async (locale: string, products: number, customers: number): Promise<VueWrapper> => {
    await setLocale(locale);
    return mount(SalesPlanRangeChanges, {
        props: {
            changes: [
                {
                    id: 'c1',
                    effectiveFrom: '2026-01-15T00:00:00.000Z',
                    products,
                    customers,
                    productTerritoryId: 't1',
                    productTerritoryName: 'North',
                    canDismiss: false,
                },
            ],
            tooMany: false,
            suggestions: [],
            ticked: [],
            busy: false,
            acknowledging: true,
            planId: '1',
        },
        global: { plugins: [i18n] },
    });
};
const row = async (locale: string, products: number, customers: number): Promise<string> =>
    (await panel(locale, products, customers)).find('.range-changes__change').text();

describe('SalesPlanRangeChanges', () => {
    it.each([
        [1, '1 товар 1 контрагента перешёл'],
        [3, '3 товара 3 контрагентов перешли'],
        [5, '5 товаров 5 контрагентов перешли'],
        [11, '11 товаров 11 контрагентов перешли'],
        [14, '14 товаров 14 контрагентов перешли'],
        [21, '21 товар 21 контрагента перешёл'],
        [22, '22 товара 22 контрагентов перешли'],
    ])('declines the Russian counts for %i', async (count, expected) => {
        expect(await row('ru', count, count)).toContain(expected);
    });

    it('uses singular and plural in English independently for each count', async () => {
        expect(await row('en', 1, 3)).toContain('1 product of 3 counterparties moved');
        expect(await row('en', 3, 1)).toContain('3 products of 1 counterparty moved');
    });

    it('makes the change text the checkbox label and keeps its meaning for screen readers', async () => {
        const wrapper = await panel('en', 3, 3);
        const label = wrapper.find('.range-changes__change label');
        expect(label.text()).toContain('3 products of 3 counterparties');
        expect(label.text()).toContain('Taken into account in this plan');
        await label.find('input').setValue(true);
        expect(wrapper.emitted('toggle')).toEqual([['c1', true]]);
    });
});
