import type { LineTrace, TraceCandidate } from './price-trace';

const UNMET = [
    'threshold-not-reached',
    'trigger-quantity-not-reached',
    'condition-not-reached',
] as const;

export const MAX_STEPS_PER_LINE = 3;

export interface LineUnits {
    weightKg: number;
    // The line's unit price as it counts towards the order total.
    unitPrice: number;
}

function perUnit(c: TraceCandidate, trace: LineTrace, units: LineUnits): number {
    if (c.metric === 'quantity') return 1;
    if (c.metric === 'weight') return units.weightKg;
    return c.kind === 'setup' ? units.unitPrice : trace.basePrice;
}

// Candidate quantities only: each one still has to be confirmed by pricing the line with it.
export function quantitySteps(trace: LineTrace, units: LineUnits): number[] {
    const steps = new Set<number>();
    for (const c of trace.candidates) {
        if (c.applicable || !(UNMET as readonly string[]).includes(c.reason)) continue;
        if (c.percent <= Math.max(trace.percent ?? 0, 0)) continue;
        if (!c.metric || c.have === undefined || c.need === undefined) continue;
        const unit = perUnit(c, trace, units);
        if (unit <= 0) continue;
        const add = Math.ceil((c.need - c.have) / unit - 1e-9);
        if (add > 0 && Number.isSafeInteger(add)) steps.add(add);
    }
    return [...steps].sort((a, b) => a - b).slice(0, MAX_STEPS_PER_LINE);
}
