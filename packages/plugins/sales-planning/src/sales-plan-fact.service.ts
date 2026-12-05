import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';

import { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { KpiFactSourceService, type SplitRead } from './kpi-fact-source.service';
import { newSliceCallBudget } from '@mivend/plugin-analytics';
import {
    MAX_FACT_CALLS,
    factSegments,
    planFactFilters,
    type FactFilterPlan,
    type FactSegment,
} from './kpi-rules';
import { mapLimit } from './map-limit';
import { levelOf } from './line-scope';
import { factOfLines, outsideOfLines, sumTables, type FactTable } from './sales-plan-fact-calc';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { businessTimeZone, periodBounds } from './sales-plan-period';
import { TerritoryRangeRowsService } from './territory-range-rows.service';
import { windowsByCustomer } from './territory-range-split';
import type { PlanBasis } from './types';

export interface SalesPlanFactRowDto {
    lineId: string;
    metric: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    // Territory plans: the assignee's turnover outside the territory members; null elsewhere or when unknown.
    outsideFact: number | null;
    // Why there is no figure: unsupported filter or split, empty slice set, no fact source, no analytics right or analytics unavailable.
    unavailableReason: string | null;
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
        const read: SplitRead = { budget: newSliceCallBudget(), scope: null };
        const outcomes = new Map<number, FactOutcome>();
        for (const code of kpiCodes) {
            const kpiLines = shown.filter(line => line.metric === code);
            const outcome =
                calls > MAX_FACT_CALLS
                    ? () => ({ fact: null, reason: 'fact request too large', outside: null })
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
                const { fact, reason, outside } = outcomes.get(line.id as number) ?? {
                    fact: null,
                    reason: null,
                    outside: null,
                };
                return {
                    lineId: String(line.id),
                    metric: line.metric,
                    plan: line.amount,
                    fact,
                    gap: fact === null ? null : fact - line.amount,
                    outsideFact: fact === null ? null : outside,
                    unavailableReason: fact === null ? reason : null,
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
        read: SplitRead,
    ): Promise<(lineId: number) => FactOutcome> {
        const none =
            (reason: string): ((lineId: number) => FactOutcome) =>
            () => ({ fact: null, reason, outside: null });
        const kpi = version.snapshot?.kpis[code];
        if (!kpi) return none('no fact source');
        if (!mayReadFact) return none('no analytics right');
        const sets = version.snapshot?.sets ?? {};
        const plans: Array<{ segment: FactSegment; filters: FactFilterPlan }> = [];
        for (const segment of factSegments(kpi, sets, plan.periodStart, plan.periodEnd)) {
            const verdict = planFactFilters(kpi, sets, version.basis, segment);
            if (!verdict.ok) return none(verdict.reason);
            plans.push({ segment, filters: verdict.plan });
        }
        const territory = (plan.territoryId ?? null) !== null;
        const customerIds = [
            ...new Set(kpiLines.filter(l => l.kind === 'customer').map(l => l.subjectId)),
        ];
        const split = territory
            ? await this.ranges.rangesFor(
                  ctx,
                  version.id as number,
                  plan.territoryId as number,
                  customerIds,
                  { from: plan.periodStart, to: plan.periodEnd },
              )
            : null;
        if (split && version.basis !== 'orders') return none('unsupported split');
        const currencies = new Set<string>();
        const table = async (by: 'manager' | 'customer'): Promise<FactTable | null> => {
            const tables = await mapLimit(
                plans.map(({ segment, filters }) => () => {
                    const bounds = periodBounds(segment.from, segment.to, timeZone);
                    if (by === 'customer' && split) {
                        return this.source.fetchSplit(
                            ctx,
                            split.mode,
                            bounds,
                            filters,
                            customerIds,
                            windowsByCustomer(split.rows, segment, timeZone),
                            read,
                        );
                    }
                    return this.source.fetch(ctx, version.basis, by, bounds, filters);
                }),
                FACT_CONCURRENCY,
            );
            for (const entry of tables) if (entry?.currency) currencies.add(entry.currency);
            return tables.every((t): t is FactTable => t !== null) ? sumTables(tables) : null;
        };
        const [managers, customers] = await Promise.all([
            kpiLines.some(line => line.kind !== 'customer') && !split ? table('manager') : null,
            kpiLines.some(line => line.kind === 'customer') || territory ? table('customer') : null,
        ]);
        // Months answered in different currencies are never added up.
        if (currencies.size > 1) return none('mixed currencies');
        if (read.budget.exceeded) return none('fact request too large');
        const fact = factOfLines(
            kpiLines.map(line => ({
                id: line.id as number,
                parentLineId: line.parentLineId,
                kind: line.kind,
                subjectId: line.subjectId,
            })),
            managers,
            customers,
            territory,
        );
        const outside = territory
            ? outsideOfLines(
                  kpiLines.map(line => ({
                      id: line.id as number,
                      parentLineId: line.parentLineId,
                      kind: line.kind,
                      subjectId: line.subjectId,
                  })),
                  managers,
                  fact,
              )
            : new Map<number, number>();
        return lineId => {
            const value = fact.get(lineId) ?? null;
            return {
                fact: value,
                reason: value === null ? 'analytics unavailable' : null,
                outside: outside.get(lineId) ?? null,
            };
        };
    }
}

const FACT_CONCURRENCY = 4;

interface FactOutcome {
    fact: number | null;
    reason: string | null;
    outside: number | null;
}
