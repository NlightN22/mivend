import type { TurnoverSlice } from '@mivend/plugin-analytics';

import { localDayStart } from './sales-plan-period';

// One territory_counterparty_product row in ERP ids; validTo is exclusive, null is open.
export interface RangeRow {
    customerErpId: string;
    productErpId: string;
    validFrom: string;
    validTo: string | null;
}

export type SplitMode = 'primary' | 'product';

// The KPI filters every slice carries, in ERP ids; an empty list means the KPI does not filter by it.
export interface SplitBase {
    manufacturerIds: readonly string[];
    productCategoryIds: readonly string[];
    customerGroupIds: readonly string[];
}

export interface RangeWindow {
    productIds: string[];
    validFrom: Date;
    validTo: Date;
}

export const dayAfter = (day: string): string => {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

// The windows of every customer inside one fact segment (both ends are dates, the end inclusive); products with the same dates share a window.
export function windowsByCustomer(
    rows: readonly RangeRow[],
    segment: { from: string; to: string },
    timeZone: string,
): Map<string, RangeWindow[]> {
    const end = dayAfter(segment.to);
    const grouped = new Map<string, Map<string, { from: string; to: string; ids: Set<string> }>>();
    for (const row of rows) {
        const from = row.validFrom > segment.from ? row.validFrom : segment.from;
        const to = row.validTo !== null && row.validTo < end ? row.validTo : end;
        if (from >= to) continue;
        const mine = grouped.get(row.customerErpId) ?? new Map();
        const key = `${from}|${to}`;
        const entry = mine.get(key) ?? { from, to, ids: new Set<string>() };
        entry.ids.add(row.productErpId);
        mine.set(key, entry);
        grouped.set(row.customerErpId, mine);
    }
    const result = new Map<string, RangeWindow[]>();
    for (const [customer, windows] of grouped) {
        result.set(
            customer,
            [...windows.values()]
                .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))
                .map(w => ({
                    productIds: [...w.ids].sort(),
                    validFrom: localDayStart(w.from, timeZone),
                    validTo: localDayStart(w.to, timeZone),
                })),
        );
    }
    return result;
}

export interface SplitSlice {
    slice: TurnoverSlice;
    customer: string;
    // 'all': every line of the customer (primary plans only); 'part': the lines of one range window.
    kind: 'all' | 'part';
}

// One slice per customer: the slices RPC answers per slice, so a customer line needs a slice of its own.
// A primary plan reads every customer over order lines, split or not, so the whole plan stays on one basis.
export function splitSlices(
    mode: SplitMode,
    customers: readonly string[],
    windows: ReadonlyMap<string, RangeWindow[]>,
    base: SplitBase,
): SplitSlice[] {
    const out: SplitSlice[] = [];
    customers.forEach((customer, index) => {
        const condition = {
            manufacturerIds: [...base.manufacturerIds],
            productCategoryIds: [...base.productCategoryIds],
        };
        // The customer id stays beside the groups (AND), so the viewer scope still cuts the slice.
        const who = { customerIds: [customer], customerGroupIds: [...base.customerGroupIds] };
        if (mode === 'primary') {
            out.push({
                customer,
                kind: 'all',
                slice: {
                    sliceId: `a${index}`,
                    ...who,
                    condition,
                },
            });
        }
        (windows.get(customer) ?? []).forEach((w, k) =>
            out.push({
                customer,
                kind: 'part',
                slice: {
                    sliceId: `p${index}.${k}`,
                    ...who,
                    condition: { ...condition, productIds: w.productIds },
                    validFrom: w.validFrom,
                    validTo: w.validTo,
                },
            }),
        );
    });
    return out;
}

// The days of one part of a product selection, with its conditions in ERP ids.
export interface SliceSelection {
    validFrom: Date;
    validTo: Date;
    include: SliceCondition[];
    exclude: SliceCondition[];
}

type SliceCondition = NonNullable<TurnoverSlice['includeConditions']>[number];

const later = (a: Date | null | undefined, b: Date): Date => (a && a > b ? a : b);
const earlier = (a: Date | null | undefined, b: Date): Date => (a && a < b ? a : b);

// Every slice is narrowed to the selection: one slice per selection period that shares days with its window.
export function withSelection(
    slices: readonly SplitSlice[],
    selection: readonly SliceSelection[],
): SplitSlice[] {
    return slices.flatMap(({ slice, ...entry }) =>
        selection.flatMap((part, index) => {
            const validFrom = later(slice.validFrom, part.validFrom);
            const validTo = earlier(slice.validTo, part.validTo);
            if (validFrom >= validTo) return [];
            return [
                {
                    ...entry,
                    slice: {
                        ...slice,
                        sliceId: `${slice.sliceId}.s${index}`,
                        validFrom,
                        validTo,
                        includeConditions: part.include,
                        excludeConditions: part.exclude,
                    },
                },
            ];
        }),
    );
}

// Primary: the customer's lines minus the lines in its product ranges; product: the lines in the range.
export function customerFacts(
    mode: SplitMode,
    slices: readonly SplitSlice[],
    minorBySlice: ReadonlyMap<string, number>,
    answered: ReadonlySet<string>,
    complete: boolean,
): Map<string, number> {
    const values = new Map<string, number>();
    for (const { slice, customer, kind } of slices) {
        const minor = minorBySlice.get(slice.sliceId) ?? 0;
        const sign = mode === 'primary' && kind === 'part' ? -1 : 1;
        values.set(customer, (values.get(customer) ?? 0) + sign * minor);
    }
    if (!complete) {
        for (const customer of [...values.keys()])
            if (!answered.has(customer)) values.delete(customer);
    }
    return values;
}
