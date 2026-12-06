import { emptyGrossProfitFilters, type GrossProfitFilters } from '@mivend/plugin-analytics';

import type { FactFilterPlan } from './kpi-rules';
import type { SliceCondition, SliceSelection } from './territory-range-split';

// The call has one product condition (lists ANDed) and flat exclude lists, so only selections that fit them exactly are sent.
export const MAX_GROSS_PROFIT_EXCLUDES = 1000;

type Lists = Pick<
    GrossProfitFilters,
    'manufacturerIds' | 'manufacturerGroupIds' | 'productCategoryIds' | 'productIds'
>;

const LIST_KEYS = [
    'manufacturerIds',
    'manufacturerGroupIds',
    'productCategoryIds',
    'productIds',
] as const;

export type GrossProfitMapping = { ok: true; filters: GrossProfitFilters } | { ok: false };

const bad: GrossProfitMapping = { ok: false };

// A list the KPI and the selection both set cannot be ANDed inside one field.
function include(base: Lists, conditions: readonly SliceCondition[]): GrossProfitFilters | null {
    const out = { ...emptyGrossProfitFilters(), ...structuredClone(base) };
    if (conditions.length === 0) return out;
    const onlyProducts = conditions.every(
        c =>
            (c.productIds?.length ?? 0) > 0 &&
            LIST_KEYS.every(k => k === 'productIds' || !c[k]?.length) &&
            !c.propertyFilters?.length,
    );
    if (conditions.length > 1) {
        if (!onlyProducts || out.productIds.length) return null;
        out.productIds = [...new Set(conditions.flatMap(c => c.productIds ?? []))];
        return out;
    }
    const [one] = conditions;
    for (const key of LIST_KEYS) {
        const own = one[key] ?? [];
        if (own.length && out[key].length) return null;
        if (own.length) out[key] = [...own];
    }
    out.propertyFilters = one.propertyFilters ?? [];
    return out;
}

function exclude(out: GrossProfitFilters, conditions: readonly SliceCondition[]): boolean {
    for (const c of conditions) {
        const set = LIST_KEYS.filter(k => c[k]?.length);
        if (set.length !== 1 || c.propertyFilters?.length) return false;
        const target = {
            manufacturerIds: 'excludeManufacturerIds',
            manufacturerGroupIds: 'excludeManufacturerGroupIds',
            productCategoryIds: 'excludeProductCategoryIds',
            productIds: 'excludeProductIds',
        } as const;
        out[target[set[0]]].push(...(c[set[0]] ?? []));
    }
    return LIST_KEYS.every(k => {
        const list = out[`exclude${k[0].toUpperCase()}${k.slice(1)}` as keyof GrossProfitFilters];
        return (list as string[]).length <= MAX_GROSS_PROFIT_EXCLUDES;
    });
}

// The KPI filters and one selection period as the request filters; customers are added by the caller.
export function grossProfitFilters(
    plan: FactFilterPlan,
    customerGroupIds: readonly string[],
    categoryIds: readonly string[],
    part: Pick<SliceSelection, 'include' | 'exclude'> | null,
): GrossProfitMapping {
    const base: Lists = {
        manufacturerIds: [...plan.manufacturerIds],
        manufacturerGroupIds: [],
        productCategoryIds: [...categoryIds],
        productIds: [],
    };
    const out = include(base, part?.include ?? []);
    if (!out || !exclude(out, part?.exclude ?? [])) return bad;
    out.organizationIds = [...plan.organizationIds];
    out.counterpartyGroupIds = [...customerGroupIds];
    return { ok: true, filters: out };
}
