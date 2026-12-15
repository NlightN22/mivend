import { describe, expect, it } from 'vitest';

import { allocateAcross, formatQuantity, mergeSalesLines } from '../../rebate-line-allocation';
import type { SalesLine } from '../../rebate-sales-lines';

const line = (patch: Partial<SalesLine>): SalesLine => ({
    documentId: 'd1',
    documentType: 'sale',
    documentDate: '2027-01-10',
    documentNumber: null,
    baseDocumentId: null,
    productErpId: 'p1',
    quantity: 1000,
    baseAmount: 100,
    ...patch,
});

describe('allocateAcross', () => {
    it('adds up to the total and gives the remainder to the largest line', () => {
        const parts = allocateAcross(100, [1, 1, 2]);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(100);
        expect(parts).toEqual([25, 25, 50]);
        expect(allocateAcross(10, [1, 1, 1])).toEqual([4, 3, 3]);
    });

    it('is deterministic: a tie goes to the first largest line', () => {
        expect(allocateAcross(7, [5, 5])).toEqual([4, 3]);
        expect(allocateAcross(7, [5, 5])).toEqual(allocateAcross(7, [5, 5]));
    });

    it('allocates a negative total with non-positive shares that add up', () => {
        const parts = allocateAcross(-101, [30, 70]);
        expect(parts.every(p => p <= 0)).toBe(true);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(-101);
        expect(Object.is(allocateAcross(-5, [0, 5])[0], 0)).toBe(true);
    });

    it('refuses nothing to allocate across', () => {
        expect(() => allocateAcross(5, [])).toThrow();
        expect(() => allocateAcross(5, [0, 0])).toThrow();
    });
});

describe('mergeSalesLines', () => {
    it('sums the same document and product and keeps the base document of the largest row', () => {
        const merged = mergeSalesLines([
            line({ documentType: 'return', baseDocumentId: 'a', baseAmount: -10, quantity: -1000 }),
            line({ documentType: 'return', baseDocumentId: 'b', baseAmount: -30, quantity: -2000 }),
        ]);
        expect(merged).toEqual([
            expect.objectContaining({ baseDocumentId: 'b', baseAmount: -40, quantity: -3000 }),
        ]);
    });

    it('makes the quantity unknown when one row has none and sorts by document and product', () => {
        const merged = mergeSalesLines([
            line({ documentId: 'b' }),
            line({ documentId: 'a', productErpId: 'z', quantity: null }),
            line({ documentId: 'a', productErpId: 'z', quantity: 5 }),
        ]);
        expect(merged.map(m => [m.documentId, m.quantity])).toEqual([
            ['a', null],
            ['b', 1000],
        ]);
    });
});

describe('formatQuantity', () => {
    it('writes three fraction digits and keeps the sign', () => {
        expect(formatQuantity(12_500)).toBe('12.500');
        expect(formatQuantity(-500)).toBe('-0.500');
        expect(formatQuantity(null)).toBeNull();
    });
});
