export const POLICY_KINDS = ['compatibility', 'limit'] as const;
export type PolicyKind = (typeof POLICY_KINDS)[number];

export const POLICY_STATUSES = ['draft', 'published', 'retired'] as const;
export type PolicyStatus = (typeof POLICY_STATUSES)[number];

// The ADR-010 waterfall steps that compete for the price of a line.
export const PRICE_STEPS = ['special-terms', 'marketing', 'operative'] as const;
export type PriceStep = (typeof PRICE_STEPS)[number];

export const COMPATIBILITY_MODES = [
    'largest-benefit',
    'priority',
    'cap',
    'stacking',
    'exclusive',
    'best-deal',
    'group-exclusive',
] as const;
export type CompatibilityMode = (typeof COMPATIBILITY_MODES)[number];

export const LIMIT_TYPES = [
    'rate-cap',
    'benefit-cap-order',
    'benefit-cap-partner',
    'benefit-cap-period',
    'total-budget',
    'application-count',
    'min-margin',
] as const;
export type LimitType = (typeof LIMIT_TYPES)[number];

export const EXHAUSTION_BEHAVIOURS = [
    'block',
    'approval',
    'stop-benefit',
    'forecast-only',
] as const;
export type ExhaustionBehaviour = (typeof EXHAUSTION_BEHAVIOURS)[number];

export interface CompatibilityRules {
    mode: CompatibilityMode;
    // Priority and stacking: the sequence of steps.
    stepOrder?: PriceStep[];
    // Cap: required. Stacking: optional bound of the total percent.
    capPercent?: number;
    // Exclusive: the one step that applies; group exclusive: the steps of which only one applies.
    steps?: PriceStep[];
}

export interface LimitRules {
    type: LimitType;
    // Rate cap and minimum margin.
    percent?: number;
    // Benefit caps and budget, in minor units.
    amount?: number;
    count?: number;
    // Required for every type except the rate cap, which simply caps.
    onExhaustion?: ExhaustionBehaviour;
}

export type PolicyRules = CompatibilityRules | LimitRules;

export interface ScopeRef {
    id: string;
    label: string;
    // Facet values only: what the price resolution matches on.
    facetCode?: string;
    valueCode?: string;
}

export const CUSTOMER_SCOPE_KINDS = ['all', 'partners', 'counterparty-groups'] as const;
export type CustomerScopeKind = (typeof CUSTOMER_SCOPE_KINDS)[number];
export const PRODUCT_SCOPE_KINDS = ['all', 'facet-values'] as const;
export type ProductScopeKind = (typeof PRODUCT_SCOPE_KINDS)[number];

// An empty list never means everything: "all" is chosen explicitly.
export interface PolicyScope {
    customers: { kind: CustomerScopeKind; refs: ScopeRef[] };
    products: { kind: ProductScopeKind; refs: ScopeRef[] };
}

export const MAX_SCOPE_REFS = 200;
