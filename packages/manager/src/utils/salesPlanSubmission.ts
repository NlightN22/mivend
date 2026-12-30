import type { SalesPlanPart } from '../api/salesPlans';

export interface PlanSubmission {
    // What went up at least once, the top parts still to send, and the parts the caller can send or is told about.
    shown: SalesPlanPart[];
    pending: boolean;
    nothingToSubmit: boolean;
}

// Reasons the owner of a part can act on; other reasons are plain state and not told.
export const PART_HINTS = ['CHILDREN_NOT_APPROVED', 'EMPTY', 'NO_TOTAL'];

const actionable = (part: SalesPlanPart): boolean =>
    part.canSubmit || PART_HINTS.includes(part.blockedReason ?? '');

export function planSubmission(parts: readonly SalesPlanPart[]): PlanSubmission {
    const sent = parts.some(part => part.revision > 0);
    const top = parts.filter(part => part.topLevel);
    return {
        shown: parts.filter(
            part => part.revision > 0 || (sent && part.topLevel) || actionable(part),
        ),
        pending: parts.some(part => part.status === 'submitted'),
        nothingToSubmit:
            top.length > 0 &&
            top.every(part => part.status === 'submitted' || part.status === 'approved'),
    };
}
