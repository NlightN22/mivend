import type { ApprovalReasonCode } from 'shared';

import type { ApprovalState } from './approval-state';
import type { ExternalApprovalRequestStatus } from './entities/external-approval-request.entity';
import { MANAGER_OVERRIDE_APPROVAL_CODE } from './approval-state';
import { failureDetail } from './outcome-plan';
import { orderReasonFor } from './result-decision';
import type { ApprovalResultOutcome } from './approval-event';

export interface KindRequestSnapshot {
    approvalType: string;
    version: number;
    status: ExternalApprovalRequestStatus;
    outcome: string | null;
    outcomeReason: string | null;
    httpStatus: number | null;
    lastError: string | null;
}

export interface OrderApprovalAggregate {
    state: ApprovalState;
    reason: ApprovalReasonCode | null;
    detail: string | null;
}

export interface AggregateOptions {
    requiredTypes?: ReadonlySet<string>;
    managerOverride?: boolean;
}

const NOT_REQUIRED: OrderApprovalAggregate = { state: 'NOT_REQUIRED', reason: null, detail: null };

function latestPerType(
    requests: readonly KindRequestSnapshot[],
    required: ReadonlySet<string> | undefined,
): KindRequestSnapshot[] {
    const latest = new Map<string, KindRequestSnapshot>();
    for (const r of requests) {
        if (required && !required.has(r.approvalType)) continue;
        const seen = latest.get(r.approvalType);
        if (!seen || r.version > seen.version) latest.set(r.approvalType, r);
    }
    return [...latest.values()]
        .filter(r => r.status !== 'not-required')
        .sort((a, b) => a.approvalType.localeCompare(b.approvalType));
}

function isApproved(r: KindRequestSnapshot): boolean {
    return (
        r.status === 'completed' && (r.outcome === 'approved' || r.outcome === 'manager-approved')
    );
}

function needsDecision(r: KindRequestSnapshot): OrderApprovalAggregate | null {
    if (r.status === 'failed') {
        const detail = failureDetail(r.httpStatus, r.lastError ?? '');
        return { state: 'NEEDS_MANAGER_DECISION', reason: 'REQUEST_FAILED', detail };
    }
    if (r.status !== 'completed' || isApproved(r)) return null;
    const reason = orderReasonFor(r.outcome as ApprovalResultOutcome, r.approvalType);
    if (!reason) return null;
    return { state: 'NEEDS_MANAGER_DECISION', reason, detail: r.outcomeReason };
}

// Per-kind truth lives in the request rows; the order columns are this aggregate.
export function computeOrderApproval(
    requests: readonly KindRequestSnapshot[],
    options: AggregateOptions = {},
): OrderApprovalAggregate {
    const latest = latestPerType(requests, options.requiredTypes);
    if (latest.length === 0) return NOT_REQUIRED;
    const blocked = latest.map(needsDecision).find(a => a !== null);
    if (blocked) {
        return options.managerOverride
            ? { state: 'APPROVED', reason: MANAGER_OVERRIDE_APPROVAL_CODE, detail: null }
            : blocked;
    }
    if (latest.some(r => !isApproved(r))) {
        return { state: 'AWAITING_APPROVAL', reason: null, detail: null };
    }
    return { state: 'APPROVED', reason: null, detail: null };
}
