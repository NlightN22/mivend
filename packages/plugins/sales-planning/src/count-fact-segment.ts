import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { OrderSliceAnalyticsService } from '@mivend/plugin-analytics';

import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { segmentSelection } from './kpi-product-selection';
import { planFactFilters, productRulesOf } from './kpi-rules';
import type { FactFilterPlan, FactSegment } from './kpi-rules';
import { lastDayOf } from './count-fact-plan';
import type { SliceSelection } from './territory-range-split';

export interface SegmentRead {
    plan: FactFilterPlan;
    groups: { productCategoryIds: string[]; customerGroupIds: string[] };
    selection: SliceSelection[] | null;
}

export type SegmentVerdict = SegmentRead | string;

export async function segmentRead(
    deps: { connection: TransactionalConnection; slices: OrderSliceAnalyticsService },
    ctx: RequestContext,
    version: SalesPlanVersion,
    code: string,
    segment: FactSegment,
    timeZone: string,
): Promise<SegmentVerdict> {
    const kpi = version.snapshot?.kpis[code];
    const sets = version.snapshot?.sets ?? {};
    if (!kpi) return 'no fact source';
    const verdict = planFactFilters(kpi, sets, 'sales', segment, true);
    if (!verdict.ok) return verdict.reason;
    const groups = await deps.slices.resolveGroups(ctx, verdict.plan.groupFilters);
    if (groups.state !== 'OK') return 'fact request too large';
    if (groups.empty) return 'empty slice set';
    const rules = productRulesOf(kpi, sets);
    const whole = {
        from: `${segment.from.slice(0, 7)}-01`,
        to: lastDayOf(segment.to.slice(0, 7)),
    };
    const compiled = rules
        ? await segmentSelection(deps.connection, ctx, rules, whole, timeZone)
        : null;
    if (compiled && !compiled.ok) return compiled.reason;
    return { plan: verdict.plan, groups, selection: compiled?.selection ?? null };
}
