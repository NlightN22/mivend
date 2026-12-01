import type { ApprovalReasonCode } from 'shared';

import type { ApprovalEvent as MachineEvent } from './approval-state';
import type { ApprovalResultOutcome } from './approval-event';
import type { ApprovalDecision } from './approval-event';
import { DISCOUNT_APPROVAL_TYPE, FLOOR_APPROVAL_TYPE } from './types';
import type { ExternalApprovalRequestStatus } from './entities/external-approval-request.entity';

export const MAX_REASON_LENGTH = 1000;

export type ResultDecision =
    | { kind: 'apply' }
    | { kind: 'stale'; reason: string }
    | { kind: 'refuse'; reason: string };

export interface DecisionInput {
    entityId: string;
    orderUuid: string;
    entityVersion: number;
    requestVersion: number;
    currentVersion: number;
    requestStatus: ExternalApprovalRequestStatus;
    // This system withdrew the request (cancel intent); only the answer to its own cancel applies.
    withdrawn?: boolean;
}

const OUTCOME_EVENT: Readonly<Record<ApprovalResultOutcome, MachineEvent>> = {
    approved: 'approved',
    rejected: 'rejected',
    returned: 'returned',
    cancelled: 'cancelled',
};

export function outcomeMachineEvent(outcome: ApprovalResultOutcome): MachineEvent {
    return OUTCOME_EVENT[outcome];
}

// The service does not cancel an older open approval itself, so an older version's result must be refused.
export function decideResult(input: DecisionInput): ResultDecision {
    if (input.entityVersion !== input.requestVersion) {
        return {
            kind: 'stale',
            reason: `Result is for version ${input.entityVersion}, the request is version ${input.requestVersion}`,
        };
    }
    if (input.requestVersion < input.currentVersion) {
        return {
            kind: 'stale',
            reason: `Version ${input.requestVersion} is superseded by version ${input.currentVersion}`,
        };
    }
    if (input.withdrawn) {
        return { kind: 'stale', reason: 'The request was withdrawn by this system' };
    }
    if (input.entityId !== input.orderUuid) {
        return { kind: 'refuse', reason: 'The result is for a different document' };
    }
    if (input.requestStatus === 'completed') {
        return { kind: 'refuse', reason: 'The request already has a result' };
    }
    if (input.requestStatus === 'not-required') {
        return { kind: 'refuse', reason: 'The request was answered as not required' };
    }
    return { kind: 'apply' };
}

export function lastDecisionComment(decisions: ApprovalDecision[]): string | null {
    const comment = decisions[decisions.length - 1]?.comment?.trim();
    return comment ? comment.slice(0, MAX_REASON_LENGTH) : null;
}

const OUTCOME_REASON: Readonly<
    Record<Exclude<ApprovalResultOutcome, 'approved'>, ApprovalReasonCode>
> = {
    rejected: 'APPROVAL_REJECTED',
    returned: 'APPROVAL_RETURNED',
    cancelled: 'APPROVAL_CANCELLED',
};

const KIND_REASON: Readonly<Record<string, ApprovalReasonCode>> = {
    [FLOOR_APPROVAL_TYPE]: 'PRICE_BELOW_FLOOR',
    [DISCOUNT_APPROVAL_TYPE]: 'DISCOUNT_ABOVE_LIMIT',
};

export function orderReasonFor(
    outcome: ApprovalResultOutcome,
    approvalType?: string,
): ApprovalReasonCode | null {
    if (outcome === 'approved') return null;
    return (approvalType && KIND_REASON[approvalType]) || OUTCOME_REASON[outcome];
}
