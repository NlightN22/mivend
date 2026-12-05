import { describe, expect, it } from 'vitest';

import { filterByPhysicalStock, HAS_STOCK_FIELD, hasStockMapping } from '../../sellable-filter';

describe('in-stock filter of the internal backend', () => {
    it.each(['inStock', 'productInStock'])('moves the %s term to physical stock', field => {
        const query = { bool: { filter: [{ term: { [field]: true } }, { term: { sku: 'a' } }] } };
        expect(filterByPhysicalStock(query).bool.filter).toEqual([
            { term: { [HAS_STOCK_FIELD]: true } },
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
