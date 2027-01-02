import type { FrozenKpi, FrozenSet } from '../types';

export interface ManagerPerformanceRow {
    versionId: number;
    factSource: string | null;
    lineId: string;
    planNumber: string;
    metric: string;
    name: string;
    unit: string;
    brands: string[];
    periodStart: string;
    periodEnd: string;
    plan: number;
    fact: number | null;
    unavailableReason: string | null;
}

// Names of the brand sets the KPI is counted over; a KPI without one is the manager's plain plan.
export function brandNames(kpi: FrozenKpi | undefined, sets: Record<string, FrozenSet>): string[] {
    return (kpi?.filters ?? []).flatMap(filter => {
        const set = sets[filter.setCode];
        return set?.dimension === 'brand' ? [set.name] : [];
    });
}
