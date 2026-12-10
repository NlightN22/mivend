// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import SalesPlanDismissedChanges from '../../components/sales-plans/SalesPlanDismissedChanges.vue';

const base = {
    territoryName: 'North',
    effectiveFrom: '2026-01-15',
    comment: 'one small customer',
    dismissedAt: '2026-01-20T10:00:00.000Z',
};

describe('SalesPlanDismissedChanges', () => {
    it.each([
        ['en', '3 counterparties move out of the territory to "North"', 'Marked by Ann Lee'],
        ['ru', '3 контрагента уходят с территории в «North»', 'Отметил(а): Ann Lee'],
    ])('says in %s what was marked, by whom and why', async (locale, what, who) => {
        await setLocale(locale);
        const text = mount(SalesPlanDismissedChanges, {
            props: {
                changes: [
                    {
                        ...base,
                        id: 'a',
                        kind: 'transferOut',
                        customers: 3,
                        products: 0,
                        dismissedByName: 'Ann Lee',
                    },
                ],
            },
            global: { plugins: [i18n] },
        }).text();
        expect(text).toContain(what);
        expect(text).toContain(who);
        expect(text).toContain('one small customer');
    });

    it('covers range changes, product transfers and an unknown person', async () => {
        await setLocale('en');
        const text = mount(SalesPlanDismissedChanges, {
            props: {
                changes: [
                    { ...base, id: 'a', kind: 'range', customers: 1, products: 2 },
                    { ...base, id: 'b', kind: 'transferIn', customers: 4, products: 5 },
                ].map(change => ({ ...change, dismissedByName: null }) as never),
            },
            global: { plugins: [i18n] },
        }).text();
        expect(text).toContain('2 products of 1 counterparty moved');
        expect(text).toContain('(products: 5, counterparties: 4)');
        expect(text).toContain('Marked by unknown user');
    });
});
