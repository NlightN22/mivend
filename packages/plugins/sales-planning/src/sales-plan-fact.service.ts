import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';

import { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { KpiFactSourceService } from './kpi-fact-source.service';
import { planFactFilters } from './kpi-rules';
import { levelOf } from './line-scope';
import { factOfLines } from './sales-plan-fact-calc';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { businessTimeZone, periodBounds } from './sales-plan-period';
import type { PlanBasis } from './types';

export interface SalesPlanFactRowDto {
    lineId: string;
    metric: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    // Why there is no figure: unsupported filter, empty slice set, no fact source, no analytics right or analytics unavailable.
    unavailableReason: string | null;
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
    ) {}

    async fact(
        ctx: RequestContext,
        versionId: number,
        parentLineId: number | null,
        mayReadFact: boolean,
    ): Promise<SalesPlanFactDto> {
        const view = await this.lines.visibleLines(ctx, versionId);
        if (!view) throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        const { version, shown } = view;
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        const period = periodBounds(plan.periodStart, plan.periodEnd, businessTimeZone());
        const outcomes = new Map<number, FactOutcome>();
        for (const code of new Set(shown.map(line => line.metric))) {
            const kpiLines = shown.filter(line => line.metric === code);
            const outcome = await this.forKpi(ctx, version, code, kpiLines, period, mayReadFact);
            for (const line of kpiLines)
                outcomes.set(line.id as number, outcome(line.id as number));
        }
        const computedAt = new Date();
        return {
            versionId: String(versionId),
            basis: version.basis,
            rows: levelOf(shown, parentLineId).map(line => {
                const { fact, reason } = outcomes.get(line.id as number) ?? {
                    fact: null,
                    reason: null,
                };
                return {
                    lineId: String(line.id),
                    metric: line.metric,
                    plan: line.amount,
                    fact,
                    gap: fact === null ? null : fact - line.amount,
                    unavailableReason: fact === null ? reason : null,
                    computedAt,
                };
            }),
        };
    }

    // The figures of one KPI's lines: the frozen filters decide the call, and a filter the call cannot take gives no figure.
    private async forKpi(
        ctx: RequestContext,
        version: SalesPlanVersion,
        code: string,
        kpiLines: readonly SalesPlanLine[],
        period: { from: Date; to: Date },
        mayReadFact: boolean,
    ): Promise<(lineId: number) => FactOutcome> {
        const none =
            (reason: string): ((lineId: number) => FactOutcome) =>
            () => ({ fact: null, reason });
        const kpi = version.snapshot?.kpis[code];
        if (!kpi) return none('no fact source');
        if (!mayReadFact) return none('no analytics right');
        const verdict = planFactFilters(kpi, version.basis);
        if (!verdict.ok) return none(verdict.reason);
        const managers = kpiLines.some(line => line.kind !== 'customer')
            ? await this.source.fetch(ctx, version.basis, 'manager', period, verdict.plan)
            : null;
        const customers = kpiLines.some(line => line.kind === 'customer')
            ? await this.source.fetch(ctx, version.basis, 'customer', period, verdict.plan)
            : null;
        const fact = factOfLines(
            kpiLines.map(line => ({
                id: line.id as number,
                parentLineId: line.parentLineId,
                kind: line.kind,
                subjectId: line.subjectId,
            })),
            managers,
            customers,
        );
        return lineId => {
            const value = fact.get(lineId) ?? null;
            return { fact: value, reason: value === null ? 'analytics unavailable' : null };
        };
    }
}

interface FactOutcome {
    fact: number | null;
    reason: string | null;
}
