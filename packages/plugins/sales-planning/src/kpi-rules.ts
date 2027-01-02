import { UserInputError } from '@vendure/core';

import type { FrozenKpi, FrozenRule, FrozenSet, SliceDimension } from './types';

// Fact sources the analytics calls can serve; the KPI list itself is data.
export const SUPPORTED_FACT_SOURCES = [
    'turnover',
    'activeUnits',
    'gross-profit',
    'sold-weight',
] as const;
// The money measures the approval contract totals, by the fact source of the KPI; other money KPIs cannot go up.
export const APPROVAL_METRIC_BY_SOURCE: Readonly<Record<string, string>> = {
    turnover: 'turnover',
    'gross-profit': 'gross-profit',
};
export const SUPPORTED_UNITS = ['money', 'count', 'weight_kg'] as const;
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

const CYRILLIC: Record<string, string> = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'g',
    д: 'd',
    е: 'e',
    ё: 'e',
    ж: 'zh',
    з: 'z',
    и: 'i',
    й: 'y',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'h',
    ц: 'ts',
    ч: 'ch',
    ш: 'sh',
    щ: 'sch',
    ъ: '',
    ы: 'y',
    ь: '',
    э: 'e',
    ю: 'yu',
    я: 'ya',
};

// The handle of a new set or KPI is made here, never typed: transliterated name plus a short random suffix.
export function generateCode(name: string, random: () => number = Math.random): string {
    const slug = [...name.toLowerCase()]
        .map(ch => CYRILLIC[ch] ?? ch)
        .join('')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 30)
        .replace(/-+$/g, '');
    const suffix = Math.floor(random() * 36 ** 5)
        .toString(36)
        .padStart(5, '0');
    return slug ? `${slug}-${suffix}` : `item-${suffix}`;
}

// A given code is validated; without one a free generated code is taken (collisions retry).
export async function resolveCode(
    given: string | null | undefined,
    name: string,
    what: string,
    exists: (code: string) => Promise<boolean>,
): Promise<string> {
    if (given) {
        assertCode(given, what);
        if (await exists(given)) throw new UserInputError(`${what} with this code already exists`);
        return given;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
        const code = generateCode(name);
        if (!(await exists(code))) return code;
    }
    throw new UserInputError(`Could not generate a free code for the ${what}`);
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

export const MAX_PLAN_MONTHS = 36;

// The calendar months (YYYY-MM) a period touches, in order.
export function monthsOf(periodStart: string, periodEnd: string): string[] {
    const months: string[] = [];
    let [year, month] = periodStart.slice(0, 7).split('-').map(Number);
    const last = periodEnd.slice(0, 7);
    for (;;) {
        const key = `${year}-${String(month).padStart(2, '0')}`;
        months.push(key);
        if (key >= last || months.length > MAX_PLAN_MONTHS) return months;
        month += 1;
        if (month > 12) {
            month = 1;
            year += 1;
        }
    }
}

export function monthBounds(month: string): { from: string; to: string } {
    const [year, mon] = month.split('-').map(Number);
    const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
    return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

// The members of a frozen set in one calendar month (YYYY-MM).
export function membersInMonth(set: FrozenSet | undefined, month: string): string[] {
    return set?.runs.find(run => run.from <= month && month <= run.to)?.members ?? [];
}

// What one fact call covers: a run of months with the same members in every set of the KPI, cut by the plan period at
// its ends; a KPI without filters is one call over the whole period.
export interface FactSegment {
    from: string;
    to: string;
    members: Record<string, string[]>;
}

export function factSegments(
    kpi: FrozenKpi,
    sets: Readonly<Record<string, FrozenSet>>,
    periodStart: string,
    periodEnd: string,
): FactSegment[] {
    if (kpi.filters.length === 0) return [{ from: periodStart, to: periodEnd, members: {} }];
    const segments: Array<FactSegment & { key: string; lastMonth: string }> = [];
    for (const month of monthsOf(periodStart, periodEnd)) {
        const members = Object.fromEntries(
            kpi.filters.map(({ setCode }) => [setCode, membersInMonth(sets[setCode], month)]),
        );
        const key = JSON.stringify(members);
        const bounds = monthBounds(month);
        const last = segments[segments.length - 1];
        const to = bounds.to > periodEnd ? periodEnd : bounds.to;
        if (last && last.key === key) {
            last.to = to;
            last.lastMonth = month;
        } else {
            segments.push({
                from: bounds.from < periodStart ? periodStart : bounds.from,
                to,
                members,
                key,
                lastMonth: month,
            });
        }
    }
    return segments.map(({ from, to, members }) => ({ from, to, members }));
}

// A fact request evaluates KPIs x levels (manager, customer) x months calls; above this it answers nothing, never part of it.
export const MAX_FACT_CALLS = 200;

// How a frozen filter reaches the analytics calls; null when the call cannot take that slice yet.
export interface FactFilterPlan {
    manufacturerIds: string[];
    organizationIds: string[];
    groupFilters: Array<{ kind: 'PRODUCT_CATEGORY' | 'CUSTOMER_GROUP'; ids: string[] }>;
    // Product filters switch the order call to line mode: the amount is the sum of the matching lines.
    lineMode: boolean;
    // The frozen rules of a product set; only the slices call can take them.
    productRules: FrozenRule[] | null;
}

export type FactFilterVerdict =
    | { ok: true; plan: FactFilterPlan }
    | {
          ok: false;
          reason: 'unsupported filter' | 'empty slice set' | 'no fact source';
      };

const ORDER_DIMENSIONS: readonly SliceDimension[] = [
    'brand',
    'productGroup',
    'customerGroup',
    'organization',
];
const SALES_DIMENSIONS: readonly SliceDimension[] = ['customerGroup', 'brand'];

export function productRulesOf(
    kpi: FrozenKpi,
    sets: Readonly<Record<string, FrozenSet>>,
): FrozenRule[] | null {
    const set = kpi.filters.map(f => sets[f.setCode]).find(s => s?.dimension === 'product');
    return set ? (set.rules ?? []) : null;
}

// On the sales basis a product group or an organization slice is read over lines by the slices call; the plain sales call has neither.
export function salesSliceNeedsLines(
    kpi: FrozenKpi,
    sets: Readonly<Record<string, FrozenSet>>,
): boolean {
    return kpi.filters.some(({ setCode }) => {
        const dimension = sets[setCode]?.dimension;
        return dimension === 'productGroup' || dimension === 'organization';
    });
}

// A dimension or a basis the analytics service cannot filter by gives no figure at all, never zero.
export function planFactFilters(
    kpi: FrozenKpi,
    sets: Readonly<Record<string, FrozenSet>>,
    basis: 'orders' | 'sales',
    segment: FactSegment,
    // True when the figure is read over lines by slices, which take product filters on both bases.
    overLines = false,
): FactFilterVerdict {
    if (kpi.factSource === null) return { ok: false, reason: 'no fact source' };
    const bySlices = overLines || productRulesOf(kpi, sets) !== null;
    const supported = basis === 'orders' || bySlices ? ORDER_DIMENSIONS : SALES_DIMENSIONS;
    const plan: FactFilterPlan = {
        manufacturerIds: [],
        organizationIds: [],
        groupFilters: [],
        lineMode: false,
        productRules: null,
    };
    for (const filter of kpi.filters) {
        const set = sets[filter.setCode];
        const dimension = set?.dimension;
        if (dimension === 'product') {
            if (!set.rules?.some(rule => !rule.exclude))
                return { ok: false, reason: 'empty slice set' };
            plan.productRules = set.rules;
            plan.lineMode = true;
            continue;
        }
        if (!dimension || !supported.includes(dimension)) {
            return { ok: false, reason: 'unsupported filter' };
        }
        const members = segment.members[filter.setCode] ?? [];
        if (members.length === 0) return { ok: false, reason: 'empty slice set' };
        if (dimension === 'brand') plan.manufacturerIds.push(...members);
        else if (dimension === 'organization') plan.organizationIds.push(...members);
        else if (dimension === 'customerGroup') {
            plan.groupFilters.push({ kind: 'CUSTOMER_GROUP', ids: members });
        } else plan.groupFilters.push({ kind: 'PRODUCT_CATEGORY', ids: members });
        if (dimension === 'brand' || dimension === 'productGroup') plan.lineMode = true;
    }
    return { ok: true, plan };
}

// Member ids one plan may store in its snapshot, over all its sets and runs; more is refused before anything is stored.
export const MAX_FROZEN_MEMBER_IDS = 50_000;

// The ids a plan snapshot holds in its sets: members of every run and the ids named by frozen product rules.
export function frozenSetIds(sets: Readonly<Record<string, FrozenSet>>): number {
    let total = 0;
    for (const set of Object.values(sets)) {
        for (const run of set.runs) total += run.members.length;
        for (const { filter } of set.rules ?? []) {
            total +=
                (filter.collectionIds?.length ?? 0) +
                (filter.manufacturerIds?.length ?? 0) +
                (filter.properties?.flat().length ?? 0) +
                (filter.productIds?.length ?? 0);
        }
    }
    return total;
}
