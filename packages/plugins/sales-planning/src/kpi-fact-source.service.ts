import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    OrderAnalyticsService,
    OrderSliceAnalyticsService,
    SalesAnalyticsService,
} from '@mivend/plugin-analytics';
import type { SliceBasis, SliceCallBudget, SliceScope } from '@mivend/plugin-analytics';

import type { FactAmountRow, FactTable } from './sales-plan-fact-calc';
import { decimalToMinor, dominantCurrency, minorByDimension } from './sales-plan-fact-calc';
import type { FactFilterPlan } from './kpi-rules';
import { businessTimeZone } from './sales-plan-period';
import { customerFacts, managerSlices, splitSlices, withSelection } from './territory-range-split';
import type { RangeWindow, SliceSelection, SplitMode, SplitSlice } from './territory-range-split';
import type { PlanBasis } from './types';

// What the split reads of one fact read share: one call budget and one read of the viewer's scope.
export interface SplitRead {
    budget: SliceCallBudget;
    scope: Promise<SliceScope> | null;
}

// One read of customer figures over lines.
export interface LineRead {
    basis: PlanBasis;
    mode: SplitMode;
    period: { from: Date; to: Date };
    filters: FactFilterPlan;
    customers: readonly string[];
    windows: ReadonlyMap<string, RangeWindow[]>;
    // The same ranges with rule conditions in place of ids, where re-evaluating the rules gave the saved range.
    conditionWindows?: ReadonlyMap<string, RangeWindow[]> | null;
    // The product rules of the KPI, compiled; null when it has no product set.
    selection: SliceSelection[] | null;
    // Managers to count over the same lines.
    managers?: readonly string[] | null;
    // Cuts the slices to the days each customer was a member; absent counts the whole period.
    clip?: ((slices: SplitSlice[]) => SplitSlice[]) | null;
}

const ORDER_DIMENSION = {
    manager: 'COUNTERPARTY_MANAGER',
    customer: 'CUSTOMER',
    organization: 'ORGANIZATION',
} as const;
const SALES_DIMENSION = {
    manager: 'COUNTERPARTY_MANAGER',
    customer: 'COUNTERPARTY',
    organization: 'ORGANIZATION',
} as const;

interface DayAmountRow extends FactAmountRow {
    day: string | null;
}

export interface DailyTable {
    days: ReadonlyMap<string, ReadonlyMap<string, number>>;
    complete: boolean;
    currency: string | null;
}

// Customer figures, and the manager figures when managers were asked.
export type LineTables = FactTable & { managers?: FactTable };

// One analytics call per KPI and level: the frozen slice filters go to the call, the amounts are read back in minor units.
@Injectable()
export class KpiFactSourceService {
    constructor(
        private readonly orders: OrderAnalyticsService,
        private readonly sales: SalesAnalyticsService,
        private readonly slices: OrderSliceAnalyticsService,
    ) {}

    // Null when the analytics service answers anything but a result.
    async fetch(
        ctx: RequestContext,
        basis: PlanBasis,
        by: 'manager' | 'customer' | 'organization',
        period: { from: Date; to: Date },
        filters: FactFilterPlan,
    ): Promise<FactTable | null> {
        const read = await this.amounts(ctx, basis, by, period, filters, 'NONE');
        if (!read) return null;
        return {
            values: minorByDimension(read.rows),
            complete: read.complete,
            currency: dominantCurrency(read.rows),
        };
    }

    // The same figure as fetch, one amount per local day (minor units) for each dimension id.
    async fetchDaily(
        ctx: RequestContext,
        basis: PlanBasis,
        by: 'manager' | 'customer' | 'organization',
        period: { from: Date; to: Date },
        filters: FactFilterPlan,
    ): Promise<DailyTable | null> {
        const read = await this.amounts(ctx, basis, by, period, filters, 'DAY');
        if (!read) return null;
        const dominant = dominantCurrency(read.rows);
        const days = new Map<string, Map<string, number>>();
        for (const row of read.rows) {
            const minor = decimalToMinor(row.amount);
            if (row.currency !== dominant || minor === null || !row.day) continue;
            const perDay = days.get(row.dimensionId) ?? new Map<string, number>();
            perDay.set(row.day, (perDay.get(row.day) ?? 0) + minor);
            days.set(row.dimensionId, perDay);
        }
        return { days, complete: read.complete, currency: dominant };
    }

    private async amounts(
        ctx: RequestContext,
        basis: PlanBasis,
        by: 'manager' | 'customer' | 'organization',
        period: { from: Date; to: Date },
        filters: FactFilterPlan,
        granularity: 'NONE' | 'DAY',
    ): Promise<{ rows: DayAmountRow[]; complete: boolean } | null> {
        const timeZone = businessTimeZone();
        const common = { ...period, granularity, timeZone };
        const day = (d: Date | null): string | null =>
            d ? new Intl.DateTimeFormat('en-CA', { timeZone }).format(d) : null;
        if (basis === 'orders') {
            const result = await this.orders.query(ctx, {
                ...common,
                dimension: ORDER_DIMENSION[by],
                manufacturerIds: filters.manufacturerIds,
                organizationIds: filters.organizationIds,
                groupFilters: filters.groupFilters,
            });
            if (result.state !== 'OK') return null;
            return {
                rows: result.rows.map(row => ({
                    dimensionId: row.dimensionId,
                    currency: row.currency,
                    amount: filters.lineMode ? row.productAmount : row.turnover,
                    day: day(row.periodStart),
                })),
                complete: !result.limitedToVisibleCustomers,
            };
        }
        const result = await this.sales.query(ctx, {
            ...common,
            dimension: SALES_DIMENSION[by],
            manufacturerIds: filters.manufacturerIds,
            groupFilters: filters.groupFilters,
        });
        if (result.state !== 'OK') return null;
        return {
            rows: result.rows.map(row => ({
                dimensionId: row.dimensionId,
                currency: row.currency,
                amount: row.netSales.amount,
                day: day(row.periodStart),
            })),
            complete: !result.limitedToVisibleCustomers,
        };
    }

    // Customer figures over lines by slices; null when the analytics service answers anything but a result.
    async fetchSplit(
        ctx: RequestContext,
        {
            basis,
            mode,
            period,
            filters,
            customers,
            windows,
            conditionWindows,
            selection,
            clip,
            managers,
        }: LineRead,
        read: SplitRead,
    ): Promise<LineTables | null> {
        const groups = await this.slices.resolveGroups(ctx, filters.groupFilters);
        if (groups.state !== 'OK') {
            read.budget.exceeded = true;
            return null;
        }
        // A group filter that resolves to nothing gives no figure, as in the plain fact; never an unfiltered read.
        if (groups.empty) {
            const none: FactTable = { values: new Map(), complete: false, currency: null };
            return { ...none, ...(managers ? { managers: none } : {}) };
        }
        const base = {
            manufacturerIds: filters.manufacturerIds,
            productCategoryIds: groups.productCategoryIds,
            customerGroupIds: groups.customerGroupIds,
        };
        const slicesOf = (of: ReadonlyMap<string, RangeWindow[]>): SplitSlice[] | null => {
            const ranged = splitSlices(mode, customers, of, base);
            const member = clip ? clip(ranged) : ranged;
            return selection ? withSelection(member, selection) : member;
        };
        const sliceBasis: SliceBasis = basis === 'sales' ? 'SALES' : 'ORDERS';
        const split = this.cheaper(
            conditionWindows ? slicesOf(conditionWindows) : null,
            slicesOf(windows),
            sliceBasis,
        );
        if (!split) {
            read.budget.exceeded = true;
            return null;
        }
        if (split.length === 0 && !managers?.length) {
            const none: FactTable = { values: new Map(), complete: true, currency: null };
            return { ...none, ...(managers ? { managers: none } : {}) };
        }
        read.scope ??= this.slices.visibleScope(ctx);
        const scope = await read.scope;
        // A manager outside the viewer's team gets no figure, never zero.
        const asked = (managers ?? []).filter(id => scope.managers?.has(id) ?? true);
        const counted = managerSlices(asked, base);
        const ofManagers = selection ? withSelection(counted, selection) : counted;
        if (!ofManagers) {
            read.budget.exceeded = true;
            return null;
        }
        const result = await this.slices.query(ctx, {
            ...period,
            basis: sliceBasis,
            scope,
            budget: read.budget,
            granularity: 'NONE',
            timeZone: businessTimeZone(),
            organizationIds: filters.organizationIds,
            slices: [...split, ...ofManagers].map(entry => entry.slice),
        });
        if (result.state === 'TOO_LARGE') read.budget.exceeded = true;
        if (result.state !== 'OK') return null;
        const rows: FactAmountRow[] = result.rows.map(row => ({
            dimensionId: row.sliceId,
            currency: row.currency,
            amount: row.productAmount,
        }));
        const minor = minorByDimension(rows);
        const complete = !result.limitedToVisibleCustomers;
        const table = (by: SplitMode, entries: SplitSlice[], whole: boolean): FactTable => {
            const ownerOf = new Map(entries.map(entry => [entry.slice.sliceId, entry.customer]));
            const answered = new Set(result.rows.flatMap(row => ownerOf.get(row.sliceId) ?? []));
            return {
                values: customerFacts(by, entries, minor, answered, complete),
                complete: whole,
                currency: dominantCurrency(rows),
            };
        };
        return {
            ...table(mode, split, complete),
            // Every slice of a manager counts up, as the lines of a product plan do.
            ...(managers
                ? {
                      managers: table(
                          'product',
                          ofManagers,
                          complete && asked.length === managers.length,
                      ),
                  }
                : {}),
        };
    }

    // Conditions are sent unless they would take more calls than the ids of the saved range.
    private cheaper(
        conditions: SplitSlice[] | null,
        ids: SplitSlice[] | null,
        basis: SliceBasis,
    ): SplitSlice[] | null {
        if (!conditions || !ids) return conditions ?? ids;
        const calls = (split: SplitSlice[]): number =>
            this.slices.callsFor(
                split.map(entry => entry.slice),
                basis,
            );
        return calls(conditions) <= calls(ids) ? conditions : ids;
    }
}
