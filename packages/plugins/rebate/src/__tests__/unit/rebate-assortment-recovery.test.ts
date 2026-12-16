import { describe, expect, it } from 'vitest';

import { boughtWithoutReturns } from '../../rebate-assortment-recovery';
import type { SalesLine } from '../../rebate-sales-lines';

const line = (productErpId: string, quantity: number | null): SalesLine => ({
    documentId: `d-${productErpId}-${quantity}`,
    documentType: quantity !== null && quantity < 0 ? 'return' : 'sale',
    documentDate: '2027-02-01',
    documentNumber: null,
    baseDocumentId: null,
    productErpId,
    quantity,
    baseAmount: 1,
});

describe('boughtWithoutReturns', () => {
    it('drops an item whose net quantity falls to zero and keeps one that stays above', () => {
        const lines = [[line('p1', 1000)], [line('p2', 1000), line('p3', 1000)]];
        expect(
            boughtWithoutReturns([true, true], lines, [line('p1', -1000), line('p3', -1000)]),
        ).toEqual([false, true]);
    });

    it('never turns a not bought item on and ignores returns of other products', () => {
        expect(
            boughtWithoutReturns([false, true], [[], [line('p2', 1000)]], [line('p9', -1000)]),
        ).toEqual([false, true]);
    });

    it('is unknown when a quantity is unknown', () => {
        expect(boughtWithoutReturns([true], [[line('p1', null)]], [])).toBeNull();
        expect(boughtWithoutReturns([true], [[line('p1', 1000)]], [line('p1', null)])).toBeNull();
    });
});
