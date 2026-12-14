import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { MAX_SALES_CALLS_PER_READ, newSliceCallBudget } from '@mivend/plugin-analytics';

import { allocationRefusal, HISTORY_UNAVAILABLE } from './allocation-errors';
import type { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { MAX_FACT_CALLS, factSegments } from './kpi-rules';
import { SalesPlanFactService } from './sales-plan-fact.service';
import { businessTimeZone } from './sales-plan-period';
import type { PlanBasis } from './types';

export interface HistoryRequest {
    version: SalesPlanVersion;
    plan: SalesPlan;
    metric: string;
    // The children and everything below them: a head's figure is the sum of its managers.
    lines: readonly SalesPlanLine[];
    childIds: readonly number[];
    basis: PlanBasis;
    from: string;
    to: string;
    mayReadFact: boolean;
}

// The fact of each child over a chosen past period, read the way the plan fact is; a child without a figure refuses the whole read.
@Injectable()
export class AllocationHistoryService {
    constructor(private readonly facts: SalesPlanFactService) {}

    async figures(ctx: RequestContext, input: HistoryRequest): Promise<Map<number, number>> {
        const { version, plan, metric } = input;
        const kpi = version.snapshot?.kpis[metric];
        if (!kpi) throw this.unavailable('no fact source');
        const window = { ...plan, periodStart: input.from, periodEnd: input.to } as SalesPlan;
        const basisVersion = { ...version, basis: input.basis } as SalesPlanVersion;
        const levels = new Set(input.lines.map(line => (line.kind === 'partner' ? 1 : 0))).size;
        const segments = factSegments(kpi, version.snapshot?.sets ?? {}, input.from, input.to);
        const calls = segments.length * levels;
        if (calls > MAX_FACT_CALLS) throw this.unavailable('fact request too large');
        const outcome = await this.facts.forKpi(
            ctx,
            basisVersion,
            metric,
            input.lines,
            window,
            businessTimeZone(),
            input.mayReadFact,
            {
                calls,
                salesWindowCalls: 0,
                budget: newSliceCallBudget(
                    input.basis === 'sales' ? MAX_SALES_CALLS_PER_READ : undefined,
                ),
                scope: null,
            },
        );
        const result = new Map<number, number>();
        for (const id of input.childIds) {
            const { fact, reason } = outcome(id);
            if (fact === null) throw this.unavailable(reason ?? 'analytics unavailable');
            result.set(id, Math.max(0, fact));
        }
        return result;
    }

    private unavailable(reason: string): Error {
        return allocationRefusal(HISTORY_UNAVAILABLE, `History is unavailable: ${reason}`, {
            reason,
        });
    }
}
