import type { PlannedPartner } from './initial-limits-plan.service';

export interface Distribution {
    count: number;
    min: number;
    avg: number;
    median: number;
    p90: number;
    max: number;
    total: number;
}

export interface PlanSummary {
    partners: number;
    counterparties: Record<'auto' | 'manual' | 'no-history' | 'no-contract', number>;
    amountRub: Distribution | null;
    termDays: Distribution | null;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function distribution(values: number[]): Distribution | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const total = sorted.reduce((sum, v) => sum + v, 0);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    return {
        count: sorted.length,
        min: sorted[0],
        avg: round2(total / sorted.length),
        median,
        p90: sorted[Math.ceil(sorted.length * 0.9) - 1],
        max: sorted[sorted.length - 1],
        total: round2(total),
    };
}

// Amount and term are taken over the counterparties that would be applied (auto, with a contract).
export function summarizePlan(plan: PlannedPartner[]): PlanSummary {
    const counts = { auto: 0, manual: 0, 'no-history': 0, 'no-contract': 0 };
    const applied = plan.flatMap(p => p.counterparties).filter(c => c.apply === 'auto');
    for (const c of plan.flatMap(p => p.counterparties)) counts[c.apply] += 1;
    return {
        partners: plan.length,
        counterparties: counts,
        amountRub: distribution(applied.map(c => Number(c.proposal.amountMinor) / 100)),
        termDays: distribution(applied.map(c => c.proposal.termDays)),
    };
}
