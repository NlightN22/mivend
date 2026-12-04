import type { DecisionOutcome, PlanVersionStatus } from './types';

const TRANSITIONS: Record<PlanVersionStatus, readonly PlanVersionStatus[]> = {
    draft: ['submitted', 'cancelled'],
    submitted: ['approved', 'returned', 'rejected', 'cancelled'],
    approved: ['superseded', 'cancelled'],
    returned: [],
    rejected: [],
    cancelled: [],
    superseded: [],
};

export function canTransition(from: PlanVersionStatus, to: PlanVersionStatus): boolean {
    return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: PlanVersionStatus, to: PlanVersionStatus): void {
    if (!canTransition(from, to)) {
        throw new Error(`A plan version cannot go from ${from} to ${to}`);
    }
}

export function statusOfOutcome(outcome: DecisionOutcome): PlanVersionStatus {
    return outcome;
}
