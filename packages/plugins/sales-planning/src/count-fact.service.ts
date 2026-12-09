import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import {
    CustomerBaseAnalyticsService,
    OrderSliceAnalyticsService,
    type ActiveUnitCountRow,
    type ActiveUnitFilters,
    type ActivitySplit,
} from '@mivend/plugin-analytics';

import { inComposedChain } from './count-kpi';
import { countFilters } from './count-fact-filters';
import { segmentRead } from './count-fact-segment';
import { deliveryPointBase } from './count-fact-points';
import { CountFactMembersService } from './count-fact-members.service';
import {
    countedDay,
    lastDayOf,
    packRuns,
    rowsOfMonth,
    runsOf,
    thresholdText,
    type CountMonth,
} from './count-fact-plan';
import type { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import type { Outcomes } from './kpi-fact-outcome';
import { noFact } from './kpi-fact-outcome';
import type { SplitRead } from './kpi-fact-source.service';
import { factSegments, monthsOf } from './kpi-rules';
import { mapLimit } from './map-limit';
import { businessTimeZone, periodBounds } from './sales-plan-period';
import { TerritoryRangeRowsService } from './territory-range-rows.service';

// A month of one call group: its customers (already known visible) and the criteria it is counted with.
interface Slot {
    month: string;
    members: string[];
}

export interface CountSplit {
    month: string;
    by: ActivitySplit;
    rows: ActiveUnitCountRow[];
}

const today = (timeZone: string): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

// The fact of a count KPI: distinct active customers of the node's customer set in each started calendar month.
// One analytics call per run of months with the same criteria; counts are never added up across months or levels.
@Injectable()
export class CountFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly slices: OrderSliceAnalyticsService,
        private readonly base: CustomerBaseAnalyticsService,
        private readonly members: CountFactMembersService,
        private readonly ranges: TerritoryRangeRowsService,
    ) {}

    async read(
        ctx: RequestContext,
        input: {
            version: SalesPlanVersion;
            plan: SalesPlan;
            code: string;
            lines: readonly SalesPlanLine[];
            read: SplitRead;
            split?: CountSplit;
        },
    ): Promise<Outcomes> {
        const { version, plan, code, lines, read, split } = input;
        const snapshot = version.snapshot;
        const kpi = snapshot?.kpis[code];
        if (!snapshot || !kpi || plan.territoryId === null) return noFact('no customer set');
        const timeZone = businessTimeZone();
        const now = today(timeZone);
        const months = monthsOf(plan.periodStart, plan.periodEnd).filter(
            m => `${m}-01` <= now && (!split || m === split.month),
        );
        if (months.length === 0) return noFact('period not started');
        const days = new Map(months.map(m => [m, countedDay(m, now)]));
        const byDay = await this.membersOf(ctx, plan.territoryId, [...days.values()]);
        if (typeof byDay === 'string') return noFact(byDay);
        const members = new Map(months.map(m => [m, byDay.get(days.get(m) as string) ?? []]));
        const reason = await this.rangeReason(ctx, plan, members);
        if (reason) return noFact(reason);
        read.scope ??= this.slices.visibleScope(ctx);
        const scope = await read.scope;
        const results = await this.count(ctx, {
            version,
            plan,
            code,
            months,
            members,
            scope,
            read,
            split,
        });
        const latest = results[results.length - 1];
        return line =>
            inComposedChain(snapshot, lines.find(l => l.id === line) as SalesPlanLine)
                ? {
                      fact: latest.fact,
                      reason: latest.unavailableReason,
                      outside: null,
                      count: { month: latest.month, months: results },
                  }
                : { fact: null, reason: 'no customer set', outside: null };
    }

    private async membersOf(
        ctx: RequestContext,
        territoryId: number,
        days: string[],
    ): Promise<Map<string, string[]> | string> {
        try {
            return (
                (await this.members.onDays(ctx, territoryId, days)) ?? 'product range not counted'
            );
        } catch (error) {
            if (error instanceof QueryTooLargeError) return 'fact request too large';
            throw error;
        }
    }

    // The call has one customer set and no per-customer product lists, so a range cannot be left out or kept.
    private async rangeReason(
        ctx: RequestContext,
        plan: SalesPlan,
        members: ReadonlyMap<string, string[]>,
    ): Promise<string | null> {
        const all = [...new Set([...members.values()].flat())];
        try {
            const found = await this.ranges.rangesFor(ctx, plan.territoryId as number, all, {
                from: plan.periodStart,
                to: plan.periodEnd,
            });
            return found && found.rows.length > 0 ? 'product range not counted' : null;
        } catch (error) {
            // Too many range rows to check: a number cannot be shown safely.
            if (error instanceof QueryTooLargeError) return 'product range not counted';
            throw error;
        }
    }

    private async count(
        ctx: RequestContext,
        input: {
            version: SalesPlanVersion;
            plan: SalesPlan;
            code: string;
            months: string[];
            members: ReadonlyMap<string, string[]>;
            scope: { visible: ReadonlySet<string> | null };
            read: SplitRead;
            split?: CountSplit;
        },
    ): Promise<CountMonth[]> {
        const { version, plan, code, months, members, scope, read, split } = input;
        const timeZone = businessTimeZone();
        const kpi = version.snapshot?.kpis[code];
        const segments = factSegments(
            kpi!,
            version.snapshot?.sets ?? {},
            plan.periodStart,
            plan.periodEnd,
        );
        const results = new Map<string, CountMonth>();
        const fail = (month: string, reason: string, base: number | null = null): void => {
            results.set(month, { month, fact: null, base, unavailableReason: reason });
        };
        const groups = new Map<string, { filters: ActiveUnitFilters; slots: Slot[] }>();
        for (const segment of segments) {
            const inside = months.filter(
                m => segment.from.slice(0, 7) <= m && m <= segment.to.slice(0, 7),
            );
            if (inside.length === 0) continue;
            const verdict = await segmentRead(
                { connection: this.connection, slices: this.slices },
                ctx,
                version,
                code,
                segment,
                timeZone,
            );
            for (const month of inside) {
                const ids = members.get(month) as string[];
                if (typeof verdict === 'string') {
                    fail(month, verdict);
                } else if (scope.visible && ids.some(id => !scope.visible?.has(id))) {
                    fail(month, 'customers hidden');
                } else if (ids.length === 0) {
                    results.set(month, { month, fact: 0, base: 0, unavailableReason: null });
                } else {
                    const bounds = periodBounds(`${month}-01`, lastDayOf(month), timeZone);
                    const built = countFilters(
                        verdict.plan,
                        verdict.groups,
                        verdict.selection,
                        bounds,
                    );
                    if (!built.ok) {
                        fail(month, built.reason, ids.length);
                        continue;
                    }
                    const key = JSON.stringify(built.filters);
                    const group = groups.get(key) ?? { filters: built.filters, slots: [] };
                    group.slots.push({ month, members: ids });
                    groups.set(key, group);
                }
            }
        }
        const threshold = thresholdText(kpi?.count?.thresholdAmount ?? null);
        const points = kpi?.count?.countingUnit === 'delivery-point';
        const jobs = [...groups.values()].flatMap(({ filters, slots }) => {
            const packed = packRuns(runsOf(new Map(slots.map(s => [s.month, s.members]))));
            const { tooLarge } = packed;
            // A point call filters lines by the run's counterparties and counts points, so it holds one run.
            const calls = points ? packed.calls.flat().map(run => [run]) : packed.calls;
            for (const run of tooLarge) {
                for (const month of run.months)
                    fail(month, 'fact request too large', run.members.length);
            }
            return calls.map(runs => async (): Promise<void> => {
                const asked = runs.flatMap(r => r.months).sort();
                const shortfall = (reason: string): void => {
                    for (const run of runs)
                        for (const month of run.months) fail(month, reason, run.members.length);
                };
                if (read.budget.remaining < 1) {
                    read.budget.exceeded = true;
                    return shortfall('fact request too large');
                }
                read.budget.remaining -= 1;
                const answer = await this.base.countActiveUnits({
                    from: periodBounds(`${asked[0]}-01`, lastDayOf(asked[0]), timeZone).from,
                    to: periodBounds(
                        `${asked[asked.length - 1]}-01`,
                        lastDayOf(asked[asked.length - 1]),
                        timeZone,
                    ).to,
                    timeZone,
                    threshold,
                    filters,
                    sets: points ? [] : runs.map(r => ({ setId: r.setId, unitIds: r.members })),
                    ...(points && {
                        unit: 'DELIVERY_POINT' as const,
                        counterpartyIds: runs[0].members,
                    }),
                    split: split && { by: split.by },
                });
                if (answer.outcome !== 'OK') {
                    return shortfall(
                        answer.outcome === 'TOO_LARGE'
                            ? 'fact request too large'
                            : 'analytics unavailable',
                    );
                }
                for (const run of runs) {
                    const base = points
                        ? await deliveryPointBase(this.connection, ctx, run.members)
                        : run.members.length;
                    for (const month of run.months) {
                        const rows = rowsOfMonth(answer.rows, points ? '' : run.setId, month);
                        split?.rows.push(...rows);
                        const row = rows[0];
                        results.set(month, {
                            month,
                            fact: row?.activeUnits ?? 0,
                            base,
                            unavailableReason: null,
                        });
                    }
                }
            });
        });
        // Count calls queue in the service against their own deadline, so they go one by one.
        await mapLimit(jobs, 1);
        return months.map(m => results.get(m) as CountMonth);
    }
}
