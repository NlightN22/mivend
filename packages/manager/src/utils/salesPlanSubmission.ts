import type { SalesPlanPart } from '../api/salesPlans';

export interface PlanSubmission {
    // What went up at least once, and the top parts still to send; empty while nothing was sent.
    shown: SalesPlanPart[];
    pending: boolean;
    nothingToSubmit: boolean;
}

export function planSubmission(parts: readonly SalesPlanPart[]): PlanSubmission {
    const sent = parts.some(part => part.revision > 0);
    const top = parts.filter(part => part.topLevel);
    return {
        shown: sent ? parts.filter(part => part.revision > 0 || part.topLevel) : [],
        pending: parts.some(part => part.status === 'submitted'),
        nothingToSubmit:
            top.length > 0 &&
            top.every(part => part.status === 'submitted' || part.status === 'approved'),
    };
}
