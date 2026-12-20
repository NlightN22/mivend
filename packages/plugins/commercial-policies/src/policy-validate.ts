import {
    COMPATIBILITY_MODES,
    CUSTOMER_SCOPE_KINDS,
    EXHAUSTION_BEHAVIOURS,
    LIMIT_TYPES,
    MAX_SCOPE_REFS,
    PRICE_STEPS,
    PRODUCT_SCOPE_KINDS,
    type CompatibilityRules,
    type CustomerScopeKind,
    type LimitRules,
    type PolicyKind,
    type PolicyRules,
    type ProductScopeKind,
} from './types';

export interface PolicyIssue {
    field: string;
    code: string;
}

export interface PolicyDraftScope {
    customerKind: CustomerScopeKind;
    customerIds: string[];
    productKind: ProductScopeKind;
    facetValueIds: string[];
}

export interface PolicyDraft {
    name: string;
    validFrom: string;
    validTo: string;
    precedence: number;
    scope: PolicyDraftScope;
    rules: PolicyRules;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: string): boolean =>
    DAY.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isPercent = (v: unknown): boolean => typeof v === 'number' && v >= 0 && v <= 100;
const isWhole = (v: unknown): boolean => Number.isSafeInteger(v) && (v as number) > 0;

function stepList(steps: unknown, min: number): boolean {
    return (
        Array.isArray(steps) &&
        steps.length >= min &&
        new Set(steps).size === steps.length &&
        steps.every(s => (PRICE_STEPS as readonly string[]).includes(s as string))
    );
}

function compatibilityIssues(rules: CompatibilityRules): PolicyIssue[] {
    if (!COMPATIBILITY_MODES.includes(rules.mode)) return [{ field: 'mode', code: 'required' }];
    const bad = (field: string, code: string): PolicyIssue[] => [{ field, code }];
    if (rules.mode === 'priority' || rules.mode === 'stacking') {
        const issues = stepList(rules.stepOrder, PRICE_STEPS.length)
            ? []
            : bad('stepOrder', 'all-steps-once');
        const cap = rules.mode === 'stacking' ? rules.capPercent : null;
        return cap == null || isPercent(cap) ? issues : issues.concat(bad('capPercent', 'percent'));
    }
    if (rules.mode === 'cap') {
        return isPercent(rules.capPercent) ? [] : bad('capPercent', 'percent');
    }
    if (rules.mode === 'exclusive') {
        return stepList(rules.steps, 1) && rules.steps!.length === 1
            ? []
            : bad('steps', 'one-step');
    }
    if (rules.mode === 'group-exclusive') {
        return stepList(rules.steps, 2) ? [] : bad('steps', 'two-steps');
    }
    return [];
}

function limitIssues(rules: LimitRules): PolicyIssue[] {
    if (!LIMIT_TYPES.includes(rules.type)) return [{ field: 'type', code: 'required' }];
    const issues: PolicyIssue[] = [];
    if (rules.type === 'rate-cap' || rules.type === 'min-margin') {
        if (!isPercent(rules.percent)) issues.push({ field: 'percent', code: 'percent' });
    } else if (rules.type === 'application-count') {
        if (!isWhole(rules.count)) issues.push({ field: 'count', code: 'whole' });
    } else if (!isWhole(rules.amount)) {
        issues.push({ field: 'amount', code: 'whole' });
    }
    if (rules.type !== 'rate-cap' && !EXHAUSTION_BEHAVIOURS.includes(rules.onExhaustion!)) {
        issues.push({ field: 'onExhaustion', code: 'required' });
    }
    return issues;
}

export function validatePolicyDraft(kind: PolicyKind, draft: PolicyDraft): PolicyIssue[] {
    const issues: PolicyIssue[] = [];
    const name = draft.name.trim();
    if (!name || name.length > 120) issues.push({ field: 'name', code: 'required' });
    if (!isDay(draft.validFrom)) issues.push({ field: 'validFrom', code: 'date' });
    if (!isDay(draft.validTo)) issues.push({ field: 'validTo', code: 'date' });
    else if (isDay(draft.validFrom) && draft.validTo < draft.validFrom) {
        issues.push({ field: 'validTo', code: 'before-start' });
    }
    if (!Number.isSafeInteger(draft.precedence) || Math.abs(draft.precedence) > 1000) {
        issues.push({ field: 'precedence', code: 'whole' });
    }
    const { scope } = draft;
    const refIssue = (field: string, ids: string[]): void => {
        if (ids.length === 0 || ids.length > MAX_SCOPE_REFS) {
            issues.push({ field, code: 'choose' });
        }
    };
    if (!CUSTOMER_SCOPE_KINDS.includes(scope.customerKind)) {
        issues.push({ field: 'customers', code: 'required' });
    } else if (scope.customerKind !== 'all') refIssue('customers', scope.customerIds);
    if (!PRODUCT_SCOPE_KINDS.includes(scope.productKind)) {
        issues.push({ field: 'products', code: 'required' });
    } else if (scope.productKind !== 'all') refIssue('products', scope.facetValueIds);
    return issues.concat(
        kind === 'compatibility'
            ? compatibilityIssues(draft.rules as CompatibilityRules)
            : limitIssues(draft.rules as LimitRules),
    );
}

// Only the fields the chosen mode or type uses are kept, so a stored rule never carries a stale value.
export function cleanRules(kind: PolicyKind, rules: PolicyRules): PolicyRules {
    if (kind === 'compatibility') {
        const { mode, stepOrder, capPercent, steps } = rules as CompatibilityRules;
        if (mode === 'priority') return { mode, stepOrder };
        if (mode === 'stacking') {
            return capPercent == null ? { mode, stepOrder } : { mode, stepOrder, capPercent };
        }
        if (mode === 'cap') return { mode, capPercent };
        if (mode === 'exclusive' || mode === 'group-exclusive') return { mode, steps };
        return { mode };
    }
    const { type, percent, amount, count, onExhaustion } = rules as LimitRules;
    if (type === 'rate-cap') return { type, percent };
    if (type === 'min-margin') return { type, percent, onExhaustion };
    if (type === 'application-count') return { type, count, onExhaustion };
    return { type, amount, onExhaustion };
}
