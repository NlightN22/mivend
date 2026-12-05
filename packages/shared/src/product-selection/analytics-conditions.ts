import type { ProductRuleRow } from './types';

export const MAX_CONDITIONS_PER_LIST = 20;
export const MAX_IDS_PER_CONDITION_LIST = 10_000;
// The analytics request takes 50,000 ids; the rest is left to the customer and KPI filter ids of the slice.
export const MAX_SELECTION_IDS = 45_000;
export const MAX_PROPERTY_FILTERS = 50;

export interface SelectionPropertyFilter {
    propertyId: string;
    valueIds?: string[];
    contains?: string;
    min?: number;
    max?: number;
    boolValue?: boolean;
    // ANDed with the other entries of the same property; without it they are ORed.
    andWithSameProperty?: boolean;
}

// One analytics product condition in ERP ids: OR inside a list, AND between lists. Never empty.
export interface SelectionCondition {
    productIds?: string[];
    manufacturerIds?: string[];
    productCategoryIds?: string[];
    propertyFilters?: SelectionPropertyFilter[];
}

// While these days last, a line is selected when it matches any include and no exclude condition; `to` is exclusive.
export interface SelectionPeriod {
    from: string;
    to: string;
    include: SelectionCondition[];
    exclude: SelectionCondition[];
}

// EMPTY: some days select nothing; the caller must not send an unrestricted condition for them.
export type CompiledSelection =
    | { state: 'OK'; periods: SelectionPeriod[] }
    | { state: 'EMPTY' }
    | { state: 'TOO_LARGE' };

export interface RulePeriod {
    from: string;
    to: string;
    rules: number[];
}

// The period cut at every rule start and end inside it, with the indexes of the rules valid in each part.
export function rulePeriods(
    rules: readonly ProductRuleRow[],
    from: string,
    toExclusive: string,
): RulePeriod[] {
    const cuts = new Set([from, toExclusive]);
    for (const rule of rules) {
        for (const day of [rule.validFrom, rule.validTo]) {
            if (day !== null && day > from && day < toExclusive) cuts.add(day);
        }
    }
    const days = [...cuts].sort();
    const out: RulePeriod[] = [];
    for (let i = 0; i + 1 < days.length; i += 1) {
        const active = rules.flatMap((rule, index) =>
            rule.validFrom <= days[i] && (rule.validTo === null || rule.validTo > days[i])
                ? [index]
                : [],
        );
        const last = out[out.length - 1];
        if (last && last.rules.join() === active.join()) last.to = days[i + 1];
        else out.push({ from: days[i], to: days[i + 1], rules: active });
    }
    return out;
}

const MERGEABLE = ['productIds', 'manufacturerIds', 'productCategoryIds'] as const;

// Conditions holding one id list of the same kind are a union already, so they share one condition.
export function mergeConditions(conditions: readonly SelectionCondition[]): SelectionCondition[] {
    const single = new Map<(typeof MERGEABLE)[number], Set<string>>();
    const rest: SelectionCondition[] = [];
    for (const condition of conditions) {
        const keys = Object.keys(condition);
        const key = MERGEABLE.find(k => keys.length === 1 && keys[0] === k);
        if (!key) {
            rest.push(condition);
            continue;
        }
        const ids = single.get(key) ?? new Set<string>();
        for (const id of condition[key] ?? []) ids.add(id);
        single.set(key, ids);
    }
    for (const [key, ids] of single) {
        const sorted = [...ids].sort();
        for (let i = 0; i < sorted.length; i += MAX_IDS_PER_CONDITION_LIST) {
            rest.push({ [key]: sorted.slice(i, i + MAX_IDS_PER_CONDITION_LIST) });
        }
    }
    return rest;
}

export const conditionIdCount = (c: SelectionCondition): number =>
    (c.productIds?.length ?? 0) +
    (c.manufacturerIds?.length ?? 0) +
    (c.productCategoryIds?.length ?? 0) +
    (c.propertyFilters ?? []).reduce((total, f) => total + (f.valueIds?.length ?? 0), 0);

export const conditionTooWide = (c: SelectionCondition): boolean =>
    [
        c.productIds,
        c.manufacturerIds,
        c.productCategoryIds,
        ...(c.propertyFilters ?? []).map(f => f.valueIds),
    ].some(list => (list?.length ?? 0) > MAX_IDS_PER_CONDITION_LIST) ||
    (c.propertyFilters?.length ?? 0) > MAX_PROPERTY_FILTERS;
