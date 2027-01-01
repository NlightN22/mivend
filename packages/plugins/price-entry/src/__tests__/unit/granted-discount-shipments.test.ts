import { describe, expect, it } from 'vitest';

import {
    groupGrantedDiscounts,
    type GrantedDiscountFactRow,
} from '../../granted-discount-shipments';

function fact(over: Partial<GrantedDiscountFactRow>): GrantedDiscountFactRow {
    return {
        documentErpId: 'ship-1',
        documentNumber: '100',
        documentDate: new Date('2026-12-01T00:00:00Z'),
        currencyCode: 'RUB',
        productErpId: 'prod-1',
        productId: '1',
        productName: 'Product 1',
        sku: 'SKU-1',
        discountAmount: 10,
        ...over,
    };
}

describe('groupGrantedDiscounts', () => {
    it('returns nothing without facts', () => {
        expect(groupGrantedDiscounts([])).toEqual([]);
    });

    it('converts raw currency units to integer minor units', () => {
        const [shipment] = groupGrantedDiscounts([fact({ discountAmount: 12.34 })]);
        expect(shipment.items[0].amountMinor).toBe(1234);
    });

    it('rounds half away from zero and survives float noise', () => {
        const [s] = groupGrantedDiscounts([
            fact({ productErpId: 'a', discountAmount: 0.005 }),
            fact({ productErpId: 'b', discountAmount: 1.005 }),
            fact({ productErpId: 'c', discountAmount: -0.005 }),
            fact({ productErpId: 'd', discountAmount: 0.1 + 0.2 }),
        ]);
        expect(s.items.map(i => i.amountMinor)).toEqual([1, 101, -1, 30]);
    });

    it('sums the same product on two order lines within one shipment', () => {
        const [s] = groupGrantedDiscounts([
            fact({ discountAmount: 1.1 }),
            fact({ discountAmount: 2.2 }),
        ]);
        expect(s.items).toHaveLength(1);
        expect(s.items[0].amountMinor).toBe(330);
    });

    it('keeps one group per shipment document and does not merge products across documents', () => {
        const shipments = groupGrantedDiscounts([
            fact({ documentErpId: 'ship-1', documentNumber: '100' }),
            fact({ documentErpId: 'ship-2', documentNumber: '101', discountAmount: 5 }),
            fact({ documentErpId: 'ship-1', productErpId: 'prod-2', discountAmount: 3 }),
        ]);
        expect(shipments.map(s => s.documentNumber)).toEqual(['100', '101']);
        expect(shipments[0].items.map(i => i.amountMinor)).toEqual([1000, 300]);
        expect(shipments[1].items.map(i => i.amountMinor)).toEqual([500]);
    });

    it('exposes only the customer fields, never a condition or rule', () => {
        const [s] = groupGrantedDiscounts([fact({})]);
        expect(Object.keys(s.items[0]).sort()).toEqual([
            'amountMinor',
            'productId',
            'productName',
            'sku',
        ]);
        expect(Object.keys(s).sort()).toEqual([
            'currencyCode',
            'documentDate',
            'documentNumber',
            'items',
        ]);
    });
});
