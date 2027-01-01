import type { RequestContext } from '@vendure/core';
import {
    MAX_SALES_CALLS_PER_READ,
    newSliceCallBudget,
    type SliceCallBudget,
} from '@mivend/plugin-analytics';

import type { KpiFactSourceService, LineTables, SplitRead } from './kpi-fact-source.service';
import type { FactFilterPlan, FactSegment } from './kpi-rules';
import { mapLimit } from './map-limit';
import {
    coversAll,
    withMembership,
    type Membership,
    type Segment,
    type WindowRead,
} from './membership-days';
import { byUnits } from './partner-unit';
import { sumTables, type FactTable } from './sales-plan-fact-calc';
import { periodBounds } from './sales-plan-period';
import { windowsByCustomer, type RangeRow, type SliceSelection } from './territory-range-split';
import type { RangeWindow, SplitMode } from './territory-range-split';
import type { PlanBasis } from './types';

const FACT_CONCURRENCY = 4;

// Each KPI gets a full call budget: one shared budget let the first KPIs starve a later one into TOO_LARGE.
export const kpiBudget = (basis: string): SliceCallBudget =>
    newSliceCallBudget(basis === 'sales' ? MAX_SALES_CALLS_PER_READ : undefined);

// What one fact read spends: the slice budget, the plain calls and the plain sales calls added by member windows.
export type FactRead = SplitRead & { calls: number; salesWindowCalls: number };

export interface SegmentRead {
    segment: FactSegment;
    filters: FactFilterPlan;
    selection: SliceSelection[] | null;
    conditionWindows: Map<string, RangeWindow[]> | null;
}

export interface TableInput {
    basis: PlanBasis;
    timeZone: string;
    plans: readonly SegmentRead[];
    reads: ReadonlyArray<{ window: Segment & Partial<WindowRead>; filters: FactFilterPlan }>;
    // The units counted: counterparties of the partner lines (partner-unit.ts).
    customers: readonly string[];
    // Territory ranges: the saved rows, how they cut a unit and the member days.
    rows: readonly RangeRow[];
    mode: SplitMode;
    member: Membership;
    overLines: boolean;
    wantManagers: boolean;
    wantCustomers: boolean;
    // Over lines only: the managers to count.
    managers: readonly string[] | null;
    read: FactRead;
}

export interface KpiTables {
    managers: FactTable | null;
    customers: FactTable | null;
    currencies: ReadonlySet<string>;
}

// The tables of one KPI, every segment asked with its own filters and added up; one failed read leaves no table.
export async function factTables(
    source: KpiFactSourceService,
    ctx: RequestContext,
    input: TableInput,
): Promise<KpiTables> {
    const currencies = new Set<string>();
    const sum = <T extends FactTable>(tables: ReadonlyArray<T | null>): FactTable | null => {
        for (const entry of tables) if (entry?.currency) currencies.add(entry.currency);
        return tables.every((t): t is T => t !== null) ? sumTables(tables as T[]) : null;
    };
    const { basis, timeZone, member, customers, read } = input;
    const plain = (
        by: 'manager' | 'customer',
        window: Segment,
        filters: FactFilterPlan,
    ): Promise<FactTable | null> =>
        source.fetch(ctx, basis, by, periodBounds(window.from, window.to, timeZone), filters);

    if (input.overLines) {
        if (!input.wantCustomers && !input.managers) {
            return { managers: null, customers: null, currencies };
        }
        const jobs = input.plans.map(
            ({ segment, filters, selection, conditionWindows }) =>
                (): Promise<LineTables | null> =>
                    source.fetchSplit(
                        ctx,
                        {
                            basis,
                            mode: input.mode,
                            period: periodBounds(segment.from, segment.to, timeZone),
                            filters,
                            customers,
                            windows: windowsByCustomer(input.rows, segment, timeZone),
                            conditionWindows,
                            selection,
                            managers: input.managers,
                            clip:
                                member && !coversAll(member, customers, segment)
                                    ? slices => withMembership(slices, member, segment, timeZone)
                                    : null,
                        },
                        read,
                    ),
        );
        // Sales calls queue in the service against their own deadline, so they go one by one.
        const tables = await mapLimit(jobs, basis === 'sales' ? 1 : FACT_CONCURRENCY);
        return {
            customers: sum(tables),
            managers: input.managers ? sum(tables.map(t => t?.managers ?? null)) : null,
            currencies,
        };
    }

    const [managers, own] = await Promise.all([
        input.wantManagers
            ? mapLimit(
                  input.plans.map(
                      ({ segment, filters }) =>
                          () =>
                              plain('manager', segment, filters),
                  ),
                  FACT_CONCURRENCY,
              ).then(sum)
            : null,
        input.wantCustomers
            ? mapLimit(
                  input.reads.map(({ window, filters }) => async () => {
                      const found = await plain('customer', window, filters);
                      return found && byUnits(found, window.customers ?? customers);
                  }),
                  FACT_CONCURRENCY,
              ).then(sum)
            : null,
    ]);
    return { managers, customers: own, currencies };
}
