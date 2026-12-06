import { noUnitFilters, type ActiveUnitFilters } from '@mivend/plugin-analytics';

import type { FactFilterPlan } from './kpi-rules';
import type { SliceCondition, SliceSelection } from './territory-range-split';

export type CountFilters =
    | { ok: true; filters: ActiveUnitFilters }
    | { ok: false; reason: 'unsupported filter' };

const no = { ok: false, reason: 'unsupported filter' } as const;

// A condition the exclude lists of the count call can say: exactly one id list and no property filter.
function excluded(filters: ActiveUnitFilters, condition: Partial<SliceCondition>): boolean {
    const lists = {
        productIds: filters.excludeProductIds,
        manufacturerIds: filters.excludeManufacturerIds,
        manufacturerGroupIds: filters.excludeManufacturerGroupIds,
        productCategoryIds: filters.excludeProductCategoryIds,
    };
    const named = Object.entries(lists).filter(
        ([key]) => condition[key as keyof typeof lists]?.length,
    );
    if (named.length !== 1 || condition.propertyFilters?.length) return false;
    named[0][1].push(...(condition[named[0][0] as keyof typeof lists] ?? []));
    return true;
}

// The KPI's frozen filters as the criteria of one month, with the same ids the money slices carry. The call has one
// include condition and independent exclude lists, so rules it cannot say give no figure, never a different one.
export function countFilters(
    plan: FactFilterPlan,
    groups: { productCategoryIds: string[]; customerGroupIds: string[] },
    selection: readonly SliceSelection[] | null,
    month: { from: Date; to: Date },
): CountFilters {
    const filters: ActiveUnitFilters = {
        ...noUnitFilters(),
        manufacturerIds: [...plan.manufacturerIds],
        organizationIds: [...plan.organizationIds],
        productCategoryIds: [...groups.productCategoryIds],
        counterpartyGroupIds: [...groups.customerGroupIds],
    };
    if (!selection) return { ok: true, filters };
    const parts = selection.filter(p => p.validFrom < month.to && p.validTo > month.from);
    if (parts.length !== 1) return no;
    const [part] = parts;
    if (part.validFrom > month.from || part.validTo < month.to || part.include.length !== 1) {
        return no;
    }
    const include = part.include[0];
    if (
        (include.manufacturerIds?.length && filters.manufacturerIds.length) ||
        (include.productCategoryIds?.length && filters.productCategoryIds.length)
    ) {
        return no;
    }
    filters.productIds = [...(include.productIds ?? [])];
    filters.manufacturerIds.push(...(include.manufacturerIds ?? []));
    filters.manufacturerGroupIds = [...(include.manufacturerGroupIds ?? [])];
    filters.productCategoryIds.push(...(include.productCategoryIds ?? []));
    filters.propertyFilters = [...(include.propertyFilters ?? [])];
    return part.exclude.every(condition => excluded(filters, condition))
        ? { ok: true, filters }
        : no;
}
