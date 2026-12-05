import { UserInputError } from '@vendure/core';

import { MAX_PAIRS_PER_TERRITORY, MAX_EFFECTIVE_PRODUCTS } from './product-limits';

export function assertProductsWithinLimit(effectiveProducts: number): void {
    if (effectiveProducts > MAX_EFFECTIVE_PRODUCTS) {
        throw new UserInputError(
            `The rules cover ${effectiveProducts} or more products, the limit is ${MAX_EFFECTIVE_PRODUCTS}: narrow the filter or split the territory`,
        );
    }
}

export function assertPairsWithinLimit(pairs: number): void {
    if (pairs > MAX_PAIRS_PER_TERRITORY) {
        throw new UserInputError(
            `The territory would hold ${pairs} or more counterparty-product pairs, the limit is ${MAX_PAIRS_PER_TERRITORY}: narrow the filter or split the territory`,
        );
    }
}
