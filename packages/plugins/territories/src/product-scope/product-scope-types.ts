import type { ProductRuleFilter, ProductRuleRow } from 'shared';

export const PRODUCT_SCOPE_RULE_KINDS = ['brand', 'category', 'sku'] as const;
export type ProductScopeRuleKind = (typeof PRODUCT_SCOPE_RULE_KINDS)[number];
export type ProductScopeState = 'draft' | 'published' | 'retired';

// One include or exclude row; the filter is the territory product rule filter of that single kind.
export interface ProductScopeRule {
    exclude: boolean;
    kind: ProductScopeRuleKind;
    filter: ProductRuleFilter;
}

export interface ProductScopeRuleInput {
    exclude: boolean;
    kind: ProductScopeRuleKind;
    ids: readonly (string | number)[];
}

// Rows the shared product selection evaluation reads directly, with the version period as their dates.
export interface ResolvedProductScope {
    scopeUuid: string;
    version: number;
    validFrom: string;
    validTo: string | null;
    rules: (ProductRuleRow & { kind: ProductScopeRuleKind })[];
}
