import { UserInputError } from '@vendure/core';

import {
    MAX_EXPLICIT_PRODUCTS_PER_RULE,
    MAX_PAIRS_PER_TERRITORY,
    MAX_EFFECTIVE_PRODUCTS,
    MAX_RULES_PER_TERRITORY,
    MIN_NAME_PART_LENGTH,
} from './product-limits';
import { normalizeTyped } from './product-typed-characteristics';
import type { ProductRuleFilter, ProductRuleInput } from './product-rule-types';

function ids(values: readonly number[] | null | undefined, field: string): number[] | undefined {
    if (!values || values.length === 0) return undefined;
    if (values.some(v => !Number.isInteger(v) || v < 1)) {
        throw new UserInputError(`${field} must be positive integers`);
    }
    return [...new Set(values)].sort((a, b) => a - b);
}

export function normalizeFilter(filter: ProductRuleFilter): ProductRuleFilter {
    const out: ProductRuleFilter = {};
    const collectionIds = ids(filter.collectionIds, 'collectionIds');
    if (collectionIds) out.collectionIds = collectionIds;
    const manufacturerIds = ids(filter.manufacturerIds, 'manufacturerIds');
    if (manufacturerIds) out.manufacturerIds = manufacturerIds;
    const properties = (filter.properties ?? [])
        .map(values => ids(values, 'properties'))
        .filter((values): values is number[] => values !== undefined);
    if (properties.length > 0) out.properties = properties;
    if (filter.characteristics && filter.characteristics.length > 0) {
        out.characteristics = normalizeTyped(filter.characteristics);
    }
    const namePart = filter.namePart?.trim();
    if (namePart) {
        if ([...namePart].length < MIN_NAME_PART_LENGTH) {
            throw new UserInputError(
                `The name part must have at least ${MIN_NAME_PART_LENGTH} characters`,
            );
        }
        out.namePart = namePart;
    }
    const productIds = ids(filter.productIds, 'productIds');
    if (productIds) {
        if (productIds.length > MAX_EXPLICIT_PRODUCTS_PER_RULE) {
            throw new UserInputError(
                `A rule lists ${productIds.length} products, at most ${MAX_EXPLICIT_PRODUCTS_PER_RULE}: narrow it or split the rule`,
            );
        }
        out.productIds = productIds;
    }
    if (Object.keys(out).length === 0) {
        throw new UserInputError('A rule needs at least one condition');
    }
    return out;
}

export function normalizeRules(rules: readonly ProductRuleInput[]): ProductRuleInput[] {
    if (rules.length > MAX_RULES_PER_TERRITORY) {
        throw new UserInputError(
            `The territory has ${rules.length} rules, at most ${MAX_RULES_PER_TERRITORY}`,
        );
    }
    return rules.map(rule => ({
        exclude: rule.exclude,
        validTo: rule.validTo ?? null,
        filter: normalizeFilter(rule.filter),
    }));
}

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
