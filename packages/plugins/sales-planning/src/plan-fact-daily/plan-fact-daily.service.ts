import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    MAX_FACT_CALLS,
    factSegments,
    planFactFilters,
    productRulesOf,
    salesSliceNeedsLines,
    type FactFilterVerdict,
} from '../kpi-rules';
import { KpiFactSourceService } from '../kpi-fact-source.service';
import { ManagerPerformanceService } from '../manager-card/manager-performance.service';
import type { ManagerPerformanceRow } from '../manager-card/manager-performance-rules';
import { windowReads, type Segment, type WindowRead } from '../membership-days';
import { PartnerLinksService } from '../partner-links.service';
import { unitErpId } from '../partner-unit';
import { SalesPlanLinesService } from '../sales-plan-lines.service';
import { businessTimeZone, periodBounds } from '../sales-plan-period';
import {
    cumulativeByDay,
    monthlyTurnoverLines,
    stateOfMissingFact,
    type PlanFactDailyPoint,
    type PlanFactDailyState,
} from './plan-fact-daily-rules';

export interface PlanFactDailyDto {
    state: PlanFactDailyState;
    month: string;
    asOf: string;
    lines: Array<{ lineId: string; planNumber: string; name: string; brands: string[] }>;
    lineId: string | null;
    plan: number | null;
    fact: number | null;
    days: PlanFactDailyPoint[];
}

type Daily = { ok: true; perDay: Map<string, number> } | { ok: false; state: PlanFactDailyState };

interface Read {
    verdict: FactFilterVerdict;
    window: Segment & Partial<WindowRead>;
}

const failed = (state: PlanFactDailyState): Daily => ({ ok: false, state });

// The month fact of one plan line cut by day: the same filters, members and scope as the month figure.
@Injectable()
export class PlanFactDailyService {
    constructor(
        private readonly performance: ManagerPerformanceService,
        private readonly lines: SalesPlanLinesService,
        private readonly source: KpiFactSourceService,
        private readonly links: PartnerLinksService,
    ) {}

    async read(
        ctx: RequestContext,
        administratorId: string,
        month: string,
        lineId: string | null,
        today: string = localToday(),
    ): Promise<PlanFactDailyDto> {
        const empty = {
            month,
            asOf: today,
            lines: [],
            lineId: null,
            plan: null,
            fact: null,
            days: [],
        };
        const rows = monthlyTurnoverLines(
            await this.performance.read(ctx, administratorId, month),
            month,
        );
        const lines = rows.map(r => ({
            lineId: r.lineId,
            planNumber: r.planNumber,
            name: r.name,
            brands: r.brands,
        }));
        if (rows.length === 0) return { ...empty, state: 'NO_PLAN' };
        const chosen = rows.find(r => r.lineId === lineId) ?? rows[0];
        const head = { ...empty, lines, lineId: chosen.lineId, plan: chosen.plan };
        if (!ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission])) {
            return { ...head, state: 'FORBIDDEN' };
        }
        if (chosen.fact === null) {
            return { ...head, state: stateOfMissingFact(chosen.unavailableReason) };
        }
        const daily = await this.daily(ctx, chosen);
        if (!daily.ok) return { ...head, state: daily.state };
        const days = cumulativeByDay(month, today, daily.perDay);
        const last = days[days.length - 1]?.cumulative ?? 0;
        // A day series that does not add up to the month figure is never shown.
        if (last !== chosen.fact) return { ...head, state: 'UNAVAILABLE' };
        return { ...head, state: 'OK', fact: chosen.fact, days };
    }

    private async daily(ctx: RequestContext, row: ManagerPerformanceRow): Promise<Daily> {
        const view = await this.lines.visibleLines(ctx, row.versionId);
        const line = view?.shown.find(l => String(l.id) === row.lineId);
        const kpi = view?.version.snapshot?.kpis[row.metric];
        if (!view || !line || !kpi) return failed('UNAVAILABLE');
        const { version, plan } = view;
        const sets = version.snapshot?.sets ?? {};
        const sales = version.basis === 'sales';
        const overLines =
            productRulesOf(kpi, sets) !== null || (sales && salesSliceNeedsLines(kpi, sets));
        if ((plan.territoryId ?? null) !== null || overLines) return failed('UNSUPPORTED');
        if (line.kind !== 'manager' && line.kind !== 'partner') return failed('UNSUPPORTED');
        const timeZone = businessTimeZone();
        const segments = factSegments(kpi, sets, plan.periodStart, plan.periodEnd);
        const member =
            line.kind === 'partner'
                ? await this.links.membership(ctx, [line.subjectId], {
                      from: plan.periodStart,
                      to: plan.periodEnd,
                  })
                : null;
        const units = member ? [...member.keys()] : [];
        const reads = segments.flatMap((segment): Read[] => {
            const verdict = planFactFilters(kpi, sets, version.basis, segment, false);
            if (!verdict.ok) return [{ verdict, window: segment }];
            return (member ? windowReads(member, units, segment) : [segment]).map(window => ({
                verdict,
                window,
            }));
        });
        if (reads.length > MAX_FACT_CALLS) return failed('UNAVAILABLE');
        const perDay = new Map<string, number>();
        let currency: string | null = null;
        let incomplete = false;
        for (const { verdict, window } of reads) {
            if (!verdict.ok) return failed('UNSUPPORTED');
            const table = await this.source.fetchDaily(
                ctx,
                version.basis,
                member ? 'customer' : 'manager',
                periodBounds(window.from, window.to, timeZone),
                verdict.plan,
            );
            if (!table) return failed('UNAVAILABLE');
            if (table.currency) {
                if (currency && currency !== table.currency) return failed('UNAVAILABLE');
                currency = table.currency;
            }
            const wanted = member
                ? [...(window.customers ?? units)].map(unitErpId)
                : [line.subjectId];
            for (const id of wanted) {
                for (const [day, minor] of table.days.get(id) ?? []) {
                    perDay.set(day, (perDay.get(day) ?? 0) + minor);
                }
            }
            incomplete ||= !table.complete;
        }
        if (incomplete && perDay.size === 0) return failed('HIDDEN');
        return { ok: true, perDay };
    }
}

const localToday = (): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone: businessTimeZone() }).format(new Date());
