import { UserInputError } from '@vendure/core';
import { GraphQLError } from 'graphql';

import type { LineDraft } from './line-tree';
import type { FrozenKpi, KpiCountParams, PlanSnapshot } from './types';

export const COUNT_UNIT = 'count';
export const ACTIVE_UNITS_SOURCE = 'activeUnits';
export const MAX_PLAN_COUNT = 999_999_999;

export const COUNT_KPI_NEEDS_TERRITORY = 'COUNT_KPI_NEEDS_TERRITORY';
export const COUNT_PARTNER_LINE = 'COUNT_PARTNER_LINE';

export const COUNTING_UNITS = ['partner', 'delivery-point'] as const;

export function countParams(
    threshold: number | null,
    countingUnit: KpiCountParams['countingUnit'] = 'partner',
): KpiCountParams {
    if (threshold !== null && (!Number.isSafeInteger(threshold) || threshold <= 0)) {
        throw new UserInputError('The amount threshold is empty or a positive amount');
    }
    return { countingUnit, window: 'calendarMonth', thresholdAmount: threshold };
}

export const countMetricsOf = (kpis: Readonly<Record<string, FrozenKpi>>): Set<string> =>
    new Set(
        Object.entries(kpis)
            .filter(([, kpi]) => kpi.unit === COUNT_UNIT)
            .map(([code]) => code),
    );

export function assertCountPlanHasTerritory(
    kpis: Readonly<Record<string, FrozenKpi>>,
    territoryId: number | null,
): void {
    if (territoryId === null && countMetricsOf(kpis).size > 0) {
        throw new GraphQLError('A count KPI can be planned in territory plans only', {
            extensions: { code: COUNT_KPI_NEEDS_TERRITORY },
        });
    }
}

type CountedLine = Pick<LineDraft, 'kind' | 'metric' | 'targetAmount' | 'amount'> & {
    proposalAmount: number | null;
};

// Lines of a count KPI hold whole numbers of units on department, head and manager lines only.
export function assertCountLines(
    snapshot: PlanSnapshot | null,
    lines: readonly CountedLine[],
): void {
    const counts = countMetricsOf(snapshot?.kpis ?? {});
    for (const line of lines) {
        if (!counts.has(line.metric)) continue;
        if (line.kind === 'partner') {
            throw new GraphQLError('A count KPI has no partner lines', {
                extensions: { code: COUNT_PARTNER_LINE },
            });
        }
        const values = [line.targetAmount, line.amount, line.proposalAmount ?? 0];
        if (values.some(value => value > MAX_PLAN_COUNT)) {
            throw new UserInputError(`A count is at most ${MAX_PLAN_COUNT}`);
        }
    }
}

type ChainLine = { kind: string; subjectId: string; parentLineId: number | null };

// The composed chain: the top department line, the territory head and the assignee; other lines have no partner set.
export const inComposedChain = (snapshot: PlanSnapshot, line: ChainLine): boolean =>
    (line.kind === 'department' && line.parentLineId === null) ||
    (line.kind === 'head' && line.subjectId === snapshot.head?.erpId) ||
    (line.kind === 'manager' && line.subjectId === snapshot.assignee?.erpId);

// The units behind a line of a count KPI: the frozen partners, or their delivery points (pointsBase) for a
// delivery-point KPI; a line outside the composed chain has none. Null for other KPIs.
export function totalBaseOf(
    snapshot: PlanSnapshot | null,
    line: ChainLine & { metric: string },
    pointsBase: number | null = null,
): number | null {
    const kpi = snapshot?.kpis[line.metric];
    if (kpi?.unit !== COUNT_UNIT || line.kind === 'distribution') return null;
    if (!snapshot || !inComposedChain(snapshot, line)) return 0;
    if (kpi.count?.countingUnit === 'delivery-point') return pointsBase ?? 0;
    return snapshot.members?.length ?? 0;
}
