import { COUNT_UNIT, assertCountLines } from './count-kpi';
import type { LineDraft } from './line-tree';
import type { PlanSnapshot } from './types';

export const additiveKpis = (snapshot: PlanSnapshot | null): Set<string> =>
    new Set(
        Object.entries(snapshot?.kpis ?? {})
            .filter(([, kpi]) => kpi.additive)
            .map(([code]) => code),
    );

// KPIs summed up the reporting hierarchy: additive ones, and counts of active partners (a partner has one owner, a single
// KPI is one slice of one month); never summed across KPIs, slices or months.
export const hierarchySummableKpis = (snapshot: PlanSnapshot | null): Set<string> =>
    new Set(
        Object.entries(snapshot?.kpis ?? {})
            .filter(([, kpi]) => kpi.additive || kpi.unit === COUNT_UNIT)
            .map(([code]) => code),
    );

// A line belongs to a KPI the plan froze; anything else is a typo or a KPI the plan did not pick.
export function assertKnownKpis(snapshot: PlanSnapshot | null, lines: readonly LineDraft[]): void {
    const known = snapshot?.kpis ?? {};
    const missing = [...new Set(lines.map(line => line.metric))].filter(code => !(code in known));
    if (missing.length) throw new Error(`Unknown plan metric ${missing.join(', ')}`);
    assertCountLines(snapshot, lines);
}
