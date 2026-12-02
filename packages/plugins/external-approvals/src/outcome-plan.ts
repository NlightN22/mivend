import type { ApprovalReasonCode } from 'shared';

import type { ApprovalEvent } from './approval-state';
import type { ApprovalsOutcome } from './response-mapping';
import { decideRetry } from './retry-policy';
import type { ExternalApprovalRequestStatus } from './entities/external-approval-request.entity';

export interface ClaimedRequest {
    id: number;
    orderId: number;
    orderUuid: string;
    idempotencyKey: string;
    number?: string;
    approvalType?: string;
    requestBody: Record<string, unknown>;
    retryCount: number;
    firstFailedAt: Date | null;
}

export interface OutcomePlan {
    status: ExternalApprovalRequestStatus;
    approvalId: string | null;
    httpStatus: number | null;
    lastError: string | null;
    retryCount: number;
    nextRetryAt: Date | null;
    firstFailedAt: Date | null;
    sent: boolean;
    orderEvent: ApprovalEvent | null;
    orderReason: ApprovalReasonCode | null;
    orderDetail: string | null;
}

export function failureDetail(httpStatus: number | null, error: string): string {
    return httpStatus === null
        ? error.split(':')[0].trim().slice(0, 100)
        : (error.startsWith(`HTTP ${httpStatus}`) ? error : `HTTP ${httpStatus} ${error}`)
              .trim()
              .slice(0, 300);
}

export function planOutcome(
    row: ClaimedRequest,
    outcome: ApprovalsOutcome,
    now: Date,
    random: () => number = Math.random,
): OutcomePlan {
    const base: OutcomePlan = {
        status: 'accepted',
        approvalId: null,
        httpStatus: null,
        lastError: null,
        retryCount: row.retryCount,
        nextRetryAt: null,
        firstFailedAt: row.firstFailedAt,
        sent: false,
        orderEvent: null,
        orderReason: null,
        orderDetail: null,
    };
    if (outcome.kind === 'accepted') {
        return { ...base, approvalId: outcome.approvalId, sent: true };
    }
    if (outcome.kind === 'not-required') {
        return {
            ...base,
            status: 'not-required',
            approvalId: outcome.approvalId,
            sent: true,
            orderEvent: 'not-required',
        };
    }
    const httpStatus =
        outcome.kind === 'terminal' || outcome.kind === 'retry' ? outcome.httpStatus : null;
    const failed = {
        ...base,
        status: 'failed' as const,
        httpStatus,
        lastError: outcome.error,
        orderEvent: 'request-failed' as const,
        orderReason: 'REQUEST_FAILED' as const,
        orderDetail: failureDetail(httpStatus, outcome.error),
    };
    if (outcome.kind === 'terminal') return failed;
    const firstFailedAt = row.firstFailedAt ?? now;
    const decision = decideRetry(now, firstFailedAt, row.retryCount + 1, random);
    if (decision.give === 'up') {
        return { ...failed, retryCount: row.retryCount + 1, firstFailedAt };
    }
    return {
        ...base,
        status: 'queued',
        httpStatus,
        lastError: outcome.error,
        retryCount: row.retryCount + 1,
        nextRetryAt: decision.nextRetryAt,
        firstFailedAt,
    };
}
