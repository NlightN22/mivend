import { describe, expect, it } from 'vitest';
import { MAX_RULES_PER_TERRITORY, normalizeFilter, normalizeRules } from 'shared';

import { MAX_EFFECTIVE_PRODUCTS, MAX_PAIRS_PER_TERRITORY } from '../../product/product-limits';
import {
    assertPairsWithinLimit,
    assertProductsWithinLimit,
} from '../../product/product-rule-validation';

describe('normalizeFilter', () => {
    it('sorts and de-duplicates the id lists and trims the name part', () => {
        expect(
            normalizeFilter({
                collectionIds: [3, 1, 3],
                namePart: '  bolt ',
                properties: [[2, 2], []],
            }),
        ).toEqual({ collectionIds: [1, 3], namePart: 'bolt', properties: [[2]] });
    });

    it('refuses a filter with no condition', () => {
        expect(() => normalizeFilter({})).toThrow(/at least one condition/);
        expect(() => normalizeFilter({ collectionIds: [], namePart: '   ' })).toThrow(
            /at least one condition/,
        );
    });

    it('refuses a name part under three characters', () => {
        expect(() => normalizeFilter({ namePart: 'ab' })).toThrow(/at least 3 characters/);
        expect(normalizeFilter({ namePart: 'abc' })).toEqual({ namePart: 'abc' });
    });

    it('refuses bad ids and an explicit list over the limit with its size', () => {
        expect(() => normalizeFilter({ manufacturerIds: [0] })).toThrow(/positive integers/);
        expect(() => normalizeFilter({ productIds: [Number.NaN] })).toThrow(/positive integers/);
        const many = Array.from({ length: 501 }, (_, i) => i + 1);
        expect(() => normalizeFilter({ productIds: many })).toThrow(/501 products, at most 500/);
        expect(normalizeFilter({ productIds: many.slice(0, 500) }).productIds).toHaveLength(500);
    });
});

describe('limits', () => {
    it('refuses more rules than the limit with the counted size', () => {
        const rule = { exclude: false, filter: { manufacturerIds: [1] } };
        expect(normalizeRules(Array(MAX_RULES_PER_TERRITORY).fill(rule))).toHaveLength(50);
        expect(() => normalizeRules(Array(51).fill(rule))).toThrow(/51 rules, at most 50/);
    });

    it('refuses too many products or pairs with the counted size and the limit', () => {
        expect(() => assertProductsWithinLimit(MAX_EFFECTIVE_PRODUCTS)).not.toThrow();
        expect(() => assertProductsWithinLimit(MAX_EFFECTIVE_PRODUCTS + 1)).toThrow(
            /10001 or more products, the limit is 10000/,
        );
        expect(() => assertPairsWithinLimit(MAX_PAIRS_PER_TERRITORY)).not.toThrow();
        expect(() => assertPairsWithinLimit(MAX_PAIRS_PER_TERRITORY + 1)).toThrow(
            /500001 or more counterparty-product pairs, the limit is 500000/,
        );
    });
});
