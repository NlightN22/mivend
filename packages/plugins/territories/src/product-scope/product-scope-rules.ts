import { normalizeRules, type ProductRuleFilter, type ProductRuleRow } from 'shared';

import { TerritoryRefusalError } from '../territory-errors';
import {
    PRODUCT_SCOPE_RULE_KINDS,
    type ProductScopeRule,
    type ProductScopeRuleInput,
    type ProductScopeRuleKind,
    type ResolvedProductScope,
} from './product-scope-types';

const FILTER_FIELD: Record<
    ProductScopeRuleKind,
    'manufacturerIds' | 'collectionIds' | 'productIds'
> = {
    brand: 'manufacturerIds',
    category: 'collectionIds',
    sku: 'productIds',
};

function filterOf(input: ProductScopeRuleInput): ProductRuleFilter {
    if (!PRODUCT_SCOPE_RULE_KINDS.includes(input.kind)) {
        throw new TerritoryRefusalError('productScopeRuleInvalid');
    }
    return { [FILTER_FIELD[input.kind]]: input.ids.map(Number) };
}

// Same validation as territory product rules (positive ids, limits); a scope needs an include row.
export function validateScopeRules(inputs: readonly ProductScopeRuleInput[]): ProductScopeRule[] {
    const normalized = normalizeRules(
        inputs.map(input => ({ exclude: input.exclude, filter: filterOf(input) })),
        'The product scope',
    );
    const rules = normalized.map((rule, index) => ({
        exclude: rule.exclude,
        kind: inputs[index].kind,
        filter: rule.filter,
    }));
    if (!rules.some(rule => !rule.exclude)) {
        throw new TerritoryRefusalError('productScopeRuleInvalid');
    }
    return rules;
}

export const cloneScopeRules = (rules: readonly ProductScopeRule[]): ProductScopeRule[] =>
    rules.map(rule => ({
        exclude: rule.exclude,
        kind: rule.kind,
        filter: JSON.parse(JSON.stringify(rule.filter)) as ProductRuleFilter,
    }));

export interface DatedVersion {
    version: number;
    state: string;
    validFrom: string | null;
    validTo: string | null;
}

// The published or later retired version whose period holds the day; drafts never apply.
export function versionAt<T extends DatedVersion>(versions: readonly T[], day: string): T | null {
    const hit = versions.filter(
        v =>
            v.state !== 'draft' &&
            v.validFrom !== null &&
            v.validFrom <= day &&
            (v.validTo === null || day < v.validTo),
    );
    return hit.sort((a, b) => b.version - a.version)[0] ?? null;
}

export function resolvedRows(
    scopeUuid: string,
    version: { version: number; validFrom: string | null; validTo: string | null },
    rules: readonly ProductScopeRule[],
): ResolvedProductScope {
    const validFrom = version.validFrom as string;
    const rows: ProductRuleRow[] = rules.map(r => ({
        exclude: r.exclude,
        validFrom,
        validTo: version.validTo,
        filter: r.filter,
    }));
    return {
        scopeUuid,
        version: version.version,
        validFrom,
        validTo: version.validTo,
        rules: rows.map((row, i) => ({ ...row, kind: rules[i].kind })),
    };
}

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string): boolean => UUID_FORMAT.test(value);
