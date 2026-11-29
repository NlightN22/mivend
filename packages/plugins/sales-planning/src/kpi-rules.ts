import { UserInputError } from '@vendure/core';

import type { FrozenKpi, SliceDimension } from './types';

// Fact sources the analytics calls can serve; the KPI list itself is data.
export const SUPPORTED_FACT_SOURCES = ['turnover'] as const;
export const SUPPORTED_UNITS = ['money'] as const;
export const MAX_KPI_FILTERS = 5;

const CODE = /^[a-z0-9][a-z0-9-]{1,48}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function assertCode(code: string, what: string): void {
    if (!CODE.test(code)) {
        throw new UserInputError(
            `${what} code: lowercase letters, digits and dashes, 2 to 49 characters`,
        );
    }
}

export const isDay = (value: string): boolean =>
    DAY.test(value) && !Number.isNaN(Date.parse(value));

export const isMonthStart = (day: string): boolean => isDay(day) && day.endsWith('-01');

// The last day of a month: the next day starts a month.
export function isMonthEnd(day: string): boolean {
    if (!isDay(day)) return false;
    const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000);
    return next.getUTCDate() === 1;
}

// Dates are compared as text: YYYY-MM-DD sorts like the calendar.
export function overlaps(
    from: string | null,
    to: string | null,
    periodStart: string,
    periodEnd: string,
): boolean {
    return (from === null || from <= periodEnd) && (to === null || to >= periodStart);
}

export function assertWindow(from: string | null, to: string | null): void {
    if ((from !== null && !isDay(from)) || (to !== null && !isDay(to))) {
        throw new UserInputError('Invalid date');
    }
    if (from !== null && to !== null && from > to)
        throw new UserInputError('The window ends before it starts');
}

// How a frozen filter reaches the analytics calls; null when the call cannot take that slice yet.
export interface FactFilterPlan {
    manufacturerIds: string[];
    organizationIds: string[];
    groupFilters: Array<{ kind: 'PRODUCT_CATEGORY' | 'CUSTOMER_GROUP'; ids: string[] }>;
    // Product filters switch the order call to line mode: the amount is the sum of the matching lines.
    lineMode: boolean;
}

export type FactFilterVerdict =
    | { ok: true; plan: FactFilterPlan }
    | { ok: false; reason: 'unsupported filter' | 'empty slice set' | 'no fact source' };

const ORDER_DIMENSIONS: readonly SliceDimension[] = [
    'brand',
    'productGroup',
    'customerGroup',
    'organization',
];
const SALES_DIMENSIONS: readonly SliceDimension[] = ['customerGroup'];

// A dimension or a basis the analytics service cannot filter by gives no figure at all, never zero.
export function planFactFilters(kpi: FrozenKpi, basis: 'orders' | 'sales'): FactFilterVerdict {
    if (kpi.factSource === null) return { ok: false, reason: 'no fact source' };
    const supported = basis === 'orders' ? ORDER_DIMENSIONS : SALES_DIMENSIONS;
    const plan: FactFilterPlan = {
        manufacturerIds: [],
        organizationIds: [],
        groupFilters: [],
        lineMode: false,
    };
    for (const filter of kpi.filters) {
        if (!supported.includes(filter.dimension))
            return { ok: false, reason: 'unsupported filter' };
        if (filter.members.length === 0) return { ok: false, reason: 'empty slice set' };
        if (filter.dimension === 'brand') plan.manufacturerIds.push(...filter.members);
        else if (filter.dimension === 'organization') plan.organizationIds.push(...filter.members);
        else if (filter.dimension === 'customerGroup') {
            plan.groupFilters.push({ kind: 'CUSTOMER_GROUP', ids: filter.members });
        } else plan.groupFilters.push({ kind: 'PRODUCT_CATEGORY', ids: filter.members });
        if (filter.dimension === 'brand' || filter.dimension === 'productGroup')
            plan.lineMode = true;
    }
    return { ok: true, plan };
}
