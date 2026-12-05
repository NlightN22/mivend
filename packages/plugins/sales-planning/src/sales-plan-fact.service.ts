import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';

import { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { KpiFactSourceService, type SplitRead } from './kpi-fact-source.service';
import { MAX_SALES_CALLS_PER_READ, newSliceCallBudget } from '@mivend/plugin-analytics';
import { factOutcomes, noFact, type FactOutcome, type Outcomes } from './kpi-fact-outcome';
import { salesWindows, segmentSelection } from './kpi-product-selection';
import {
    MAX_FACT_CALLS,
    factSegments,
    planFactFilters,
    productRulesOf,
    type FactFilterPlan,
    type FactSegment,
} from './kpi-rules';
import { mapLimit } from './map-limit';
import {
    coversAll,
    onlyCustomers,
    windowReads,
    withMembership,
    type Segment,
} from './membership-days';
import { levelOf } from './line-scope';
import { sumTables, type FactTable } from './sales-plan-fact-calc';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { businessTimeZone, periodBounds } from './sales-plan-period';
import { TerritoryRangeConditionsService } from './territory-range-conditions.service';
import { TerritoryRangeRowsService } from './territory-range-rows.service';
import { windowsByCustomer, type RangeWindow, type SliceSelection } from './territory-range-split';
import type { PlanBasis } from './types';

export interface SalesPlanFactRowDto {
    lineId: string;
    metric: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    // Territory plans: the assignee's turnover outside the territory members; null elsewhere or when unknown.
    outsideFact: number | null;
    // Why there is no figure: unsupported filter, empty slice set, no fact source, no analytics right or analytics unavailable.
    unavailableReason: string | null;
    // True when the figure is revenue of sale lines without VAT, services not counted.
    linesWithoutVat: boolean;
    // The earliest day a range change took customers from the territory and no revision covers it (ISO date).
    rangeChangedOn: string | null;
    computedAt: Date;
}

export interface SalesPlanFactDto {
    versionId: string;
    basis: PlanBasis;
    rows: SalesPlanFactRowDto[];
}

// Plan against fact: nothing is stored, a figure the analytics service cannot return is null with a reason, never zero.
@Injectable()
export class SalesPlanFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly source: KpiFactSourceService,
        private readonly ranges: TerritoryRangeRowsService,
        private readonly acks: SalesPlanRangeAckService,
        private readonly rangeConditions: TerritoryRangeConditionsService,
    ) {}

    async fact(
        ctx: RequestContext,
        versionId: number,
        parentLineId: number | null,
        mayReadFact: boolean,
        lineIds?: readonly number[],
    ): Promise<SalesPlanFactDto> {
        const view = await this.lines.visibleLines(ctx, versionId);
        if (!view) throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        const { version, shown } = view;
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        const timeZone = businessTimeZone();
        const kpiCodes = [...new Set(shown.map(line => line.metric))];
        const calls = kpiCodes.reduce((total, code) => {
            const kpi = version.snapshot?.kpis[code];
            const levels = new Set(
                shown.filter(l => l.metric === code).map(l => (l.kind === 'customer' ? 1 : 0)),
            ).size;
            const segments = kpi
                ? factSegments(kpi, version.snapshot?.sets ?? {}, plan.periodStart, plan.periodEnd)
                : [];
            return total + segments.length * levels;
        }, 0);
        const read: FactRead = {
            calls,
            salesWindowCalls: 0,
            budget: newSliceCallBudget(
                version.basis === 'sales' ? MAX_SALES_CALLS_PER_READ : undefined,
            ),
            scope: null,
        };
        const outcomes = new Map<number, FactOutcome>();
        for (const code of kpiCodes) {
            const kpiLines = shown.filter(line => line.metric === code);
            const outcome =
                calls > MAX_FACT_CALLS
                    ? noFact('fact request too large')
                    : await this.forKpi(
                          ctx,
                          version,
                          code,
                          kpiLines,
                          plan,
                          timeZone,
                          mayReadFact,
                          read,
                      );
            for (const line of kpiLines)
                outcomes.set(line.id as number, outcome(line.id as number));
        }
        const computedAt = new Date();
        // Only the top level carries the mark, so expanding a line costs no extra read.
        const rangeChangedOn =
            parentLineId === null && !lineIds
                ? ((await this.acks.pending(ctx, plan)).map(c => c.effectiveFrom).sort()[0] ?? null)
                : null;
        return {
            versionId: String(versionId),
            basis: version.basis,
            rows: (lineIds
                ? shown.filter(line => lineIds.includes(line.id as number))
                : levelOf(shown, parentLineId)
            ).map(line => {
                const { fact, reason, outside, linesWithoutVat } = outcomes.get(
                    line.id as number,
                ) ?? { fact: null, reason: null, outside: null };
                return {
                    lineId: String(line.id),
                    metric: line.metric,
                    plan: line.amount,
                    fact,
                    gap: fact === null ? null : fact - line.amount,
                    outsideFact: fact === null ? null : outside,
                    unavailableReason: fact === null ? reason : null,
                    linesWithoutVat: linesWithoutVat ?? false,
                    rangeChangedOn,
                    computedAt,
                };
            }),
        };
    }

    // The figures of one KPI's lines: every month is asked with its own frozen members, then added up; one month
    // that cannot be answered gives no figure at all, never a partial sum.
    private async forKpi(
        ctx: RequestContext,
        version: SalesPlanVersion,
        code: string,
        kpiLines: readonly SalesPlanLine[],
        plan: SalesPlan,
        timeZone: string,
        mayReadFact: boolean,
        read: FactRead,
    ): Promise<Outcomes> {
        const kpi = version.snapshot?.kpis[code];
        if (!kpi) return noFact('no fact source');
        if (!mayReadFact) return noFact('no analytics right');
        const sets = version.snapshot?.sets ?? {};
        const territory = (plan.territoryId ?? null) !== null;
        const customerIds = [
            ...new Set(kpiLines.filter(l => l.kind === 'customer').map(l => l.subjectId)),
        ];
        const ranges = territory
            ? await this.ranges.rangesFor(
                  ctx,
                  version.id as number,
                  plan.territoryId as number,
                  customerIds,
                  { from: plan.periodStart, to: plan.periodEnd },
              )
            : null;
        const rules = productRulesOf(kpi, sets);
        // Product ranges and product rules can only be read over lines, customer by customer.
        const overLines = rules !== null || (ranges?.rows.length ?? 0) > 0;
        const sales = version.basis === 'sales';
        const segments = factSegments(kpi, sets, plan.periodStart, plan.periodEnd).flatMap(
            segment => (overLines && sales ? salesWindows(segment) : [segment]),
        );
        const plans: SegmentRead[] = [];
        for (const segment of segments) {
            const verdict = planFactFilters(kpi, sets, version.basis, segment, overLines);
            if (!verdict.ok) return noFact(verdict.reason);
            const compiled = rules
                ? await segmentSelection(this.connection, ctx, rules, segment, timeZone)
                : null;
            if (compiled && !compiled.ok) return noFact(compiled.reason);
            const conditionWindows = ranges?.rows.length
                ? await this.rangeConditions.windows(ctx, {
                      versionId: version.id as number,
                      rows: ranges.rows,
                      segment,
                      timeZone,
                  })
                : null;
            plans.push({
                segment,
                filters: verdict.plan,
                selection: compiled?.selection ?? null,
                conditionWindows,
            });
        }
        // A primary plan counts a customer only on the days it was a member of the territory.
        const member = ranges?.membership;
        const reads = plans.flatMap(({ segment, filters }) =>
            windowReads(member, customerIds, segment).map(window => ({ window, filters })),
        );
        const extra = overLines ? 0 : Math.max(0, reads.length - plans.length);
        read.calls += extra;
        if (version.basis === 'sales') read.salesWindowCalls += extra;
        if (read.calls > MAX_FACT_CALLS || read.salesWindowCalls > MAX_SALES_CALLS_PER_READ) {
            return noFact('fact request too large');
        }
        const currencies = new Set<string>();
        const table = async (by: 'manager' | 'customer'): Promise<FactTable | null> => {
            const plain = async (
                window: Segment,
                filters: FactFilterPlan,
            ): Promise<FactTable | null> =>
                this.source.fetch(
                    ctx,
                    version.basis,
                    by,
                    periodBounds(window.from, window.to, timeZone),
                    filters,
                );
            const jobs =
                by === 'customer' && !overLines
                    ? reads.map(({ window, filters }) => async () => {
                          const found = await plain(window, filters);
                          return found && onlyCustomers(found, window.customers);
                      })
                    : plans.map(({ segment, filters, selection, conditionWindows }) => () => {
                          if (by !== 'customer' || !overLines) return plain(segment, filters);
                          return this.source.fetchSplit(
                              ctx,
                              {
                                  basis: version.basis,
                                  mode: ranges?.mode ?? 'primary',
                                  period: periodBounds(segment.from, segment.to, timeZone),
                                  filters,
                                  customers: customerIds,
                                  windows: windowsByCustomer(ranges?.rows ?? [], segment, timeZone),
                                  conditionWindows,
                                  selection,
                                  clip:
                                      member && !coversAll(member, customerIds, segment)
                                          ? slices =>
                                                withMembership(slices, member, segment, timeZone)
                                          : null,
                              },
                              read,
                          );
                      });
            // Sales calls queue in the service against their own deadline, so they go one by one.
            const tables = await mapLimit(jobs, overLines && sales ? 1 : FACT_CONCURRENCY);
            for (const entry of tables) if (entry?.currency) currencies.add(entry.currency);
            return tables.every((t): t is FactTable => t !== null) ? sumTables(tables) : null;
        };
        const [managers, customers] = await Promise.all([
            !overLines && kpiLines.some(line => line.kind !== 'customer') ? table('manager') : null,
            kpiLines.some(line => line.kind === 'customer') || territory ? table('customer') : null,
        ]);
        // Months answered in different currencies are never added up.
        if (currencies.size > 1) return noFact('mixed currencies');
        if (overLines && read.budget.exceeded) return noFact('fact request too large');
        return factOutcomes({
            lines: kpiLines,
            managers,
            customers,
            territory,
            customersOnly: rules !== null && !territory,
            linesWithoutVat: overLines && sales,
        });
    }
}

const FACT_CONCURRENCY = 4;

// What one fact read spends: the slice budget, the plain calls and the plain sales calls added by member windows.
type FactRead = SplitRead & { calls: number; salesWindowCalls: number };

interface SegmentRead {
    segment: FactSegment;
    filters: FactFilterPlan;
    selection: SliceSelection[] | null;
    conditionWindows: Map<string, RangeWindow[]> | null;
}
