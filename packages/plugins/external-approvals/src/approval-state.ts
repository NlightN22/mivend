export { MANAGER_OVERRIDE_APPROVAL_CODE } from 'shared';

export type ApprovalState =
    | 'NOT_REQUIRED'
    | 'AWAITING_APPROVAL'
    | 'NEEDS_MANAGER_DECISION'
    | 'APPROVED';

export const DEFAULT_APPROVAL_STATE: ApprovalState = 'NOT_REQUIRED';

export type ApprovalEvent =
    | 'requested'
    | 'approved'
    | 'rejected'
    | 'returned'
    | 'cancelled'
    | 'not-required'
    | 'request-failed'
    | 'edited-still-required'
    | 'edited-no-longer-required'
    | 'manager-approved'
    | 'order-cancelled';

const TRANSITIONS: Readonly<
    Record<ApprovalState, Readonly<Partial<Record<ApprovalEvent, ApprovalState>>>>
> = {
    NOT_REQUIRED: { requested: 'AWAITING_APPROVAL' },
    AWAITING_APPROVAL: {
        requested: 'AWAITING_APPROVAL',
        'edited-still-required': 'AWAITING_APPROVAL',
        approved: 'APPROVED',
        rejected: 'NEEDS_MANAGER_DECISION',
        returned: 'NEEDS_MANAGER_DECISION',
        cancelled: 'NEEDS_MANAGER_DECISION',
        'request-failed': 'NEEDS_MANAGER_DECISION',
        'not-required': 'NOT_REQUIRED',
        'edited-no-longer-required': 'NOT_REQUIRED',
        'order-cancelled': 'NOT_REQUIRED',
    },
    NEEDS_MANAGER_DECISION: {
        'edited-still-required': 'AWAITING_APPROVAL',
        requested: 'AWAITING_APPROVAL',
        'edited-no-longer-required': 'NOT_REQUIRED',
        'manager-approved': 'APPROVED',
        'order-cancelled': 'NOT_REQUIRED',
    },
    APPROVED: {
        requested: 'AWAITING_APPROVAL',
        'edited-still-required': 'AWAITING_APPROVAL',
        'edited-no-longer-required': 'NOT_REQUIRED',
    },
};

export class IllegalApprovalTransitionError extends Error {
    constructor(
        readonly from: ApprovalState,
        readonly event: ApprovalEvent,
    ) {
        super(`Illegal approval transition: ${event} from ${from}`);
        this.name = 'IllegalApprovalTransitionError';
    }
}

export function transitionApprovalState(from: ApprovalState, event: ApprovalEvent): ApprovalState {
    const to = TRANSITIONS[from][event];
    if (to === undefined) {
        throw new IllegalApprovalTransitionError(from, event);
    }
    return to;
}

export function blocksExport(state: ApprovalState): boolean {
    return state === 'AWAITING_APPROVAL' || state === 'NEEDS_MANAGER_DECISION';
}
