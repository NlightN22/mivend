import { APPROVAL_METRIC_BY_SOURCE } from './kpi-rules';
import type { PlanSnapshot } from './types';

// Only a money KPI with a turnover or gross profit fact source has a total in the approval contract.
export function partKpiApprovable(
    snapshot: PlanSnapshot | null,
    line: { kind: string; metric: string },
): boolean {
    if (line.kind === 'company' || line.kind === 'distribution') return true;
    const kpi = snapshot?.kpis[line.metric];
    if ((kpi?.unit ?? 'money') !== 'money') return true;
    return (
        kpi?.factSource != null &&
        Object.prototype.hasOwnProperty.call(APPROVAL_METRIC_BY_SOURCE, kpi.factSource)
    );
}
