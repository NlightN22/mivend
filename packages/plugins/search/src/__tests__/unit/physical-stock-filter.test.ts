import { describe, expect, it } from 'vitest';

import {
    filterByPhysicalStock,
    HAS_STOCK_FIELD,
    hasStockMapping,
    PRODUCT_HAS_STOCK_FIELD,
} from '../../sellable-filter';

describe('in-stock filter of the internal backend', () => {
    it.each([
        ['inStock', HAS_STOCK_FIELD],
        ['productInStock', PRODUCT_HAS_STOCK_FIELD],
    ])('moves the %s term to physical stock', (field, target) => {
        const query = { bool: { filter: [{ term: { [field]: true } }, { term: { sku: 'a' } }] } };
        expect(filterByPhysicalStock(query).bool.filter).toEqual([
            { term: { [target]: true } },
            { term: { sku: 'a' } },
        ]);
    });

    it.each([
        [5, 0, true],
        [5, 5, false],
        [0, 0, false],
    ])('on hand %i, allocated %i -> %s', async (stockOnHand, stockAllocated, expected) => {
        const injector = {
            get: () => ({ getAvailableStock: async () => ({ stockOnHand, stockAllocated }) }),
        };
        expect(
            await hasStockMapping.valueFn({ id: 1 } as never, 'ru', injector as never, {} as never),
        ).toBe(expected);
    });
});
