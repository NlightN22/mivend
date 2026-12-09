import type { RequestContext } from '@vendure/core';
import type { ApprovalReasonCode } from 'shared';

import type { KindRequestSnapshot } from './order-approval-aggregate';
import type { ApprovalState } from './approval-state';
import type { ExternalApprovalRequestStatus } from './entities/external-approval-request.entity';
import type { ExternalApprovalResultStatus } from './entities/external-approval-result.entity';

export interface RequestRow {
    id: number;
    uuid: string;
    orderId: number;
    orderUuid: string;
    approvalType: string;
    version: number;
    status: ExternalApprovalRequestStatus;
    approvalId: string | null;
    cancelKey: string | null;
    cancelReason: string | null;
}

export interface NewResultRow {
    eventId: string;
    approvalId: string;
    requestUuid: string | null;
    eventType: string;
    outcome: string;
    entityVersion: number | null;
    status: ExternalApprovalResultStatus;
    reason: string | null;
    rawPayload?: string | null;
}

export interface CompleteRequest {
    id: number;
    approvalId: string;
    outcome: string;
    reason: string | null;
}

export interface ResultTx {
    findRequest(approvalId: string, causationId: string | undefined): Promise<RequestRow | null>;
    currentVersion(orderUuid: string, approvalType: string): Promise<number>;
    insertResult(row: NewResultRow): Promise<boolean>;
    completeRequest(input: CompleteRequest): Promise<boolean>;
    latestRequests(orderId: number): Promise<KindRequestSnapshot[]>;
    holds(orderId: number): Promise<ApprovalReasonCode[]>;
    orderApprovalState(orderId: number): Promise<ApprovalState | null>;
    writeOrderState(
        orderId: number,
        state: ApprovalState,
        reason: string | null,
        detail: string | null,
    ): Promise<void>;
}

export interface ResultStore {
    findOrderId(
        ctx: RequestContext,
        approvalId: string,
        causationId: string | undefined,
    ): Promise<number | null>;
    insertResult(ctx: RequestContext, row: NewResultRow): Promise<boolean>;
    inOrderLock<T>(
        ctx: RequestContext,
        orderId: number,
        work: (tx: ResultTx) => Promise<T>,
    ): Promise<T>;
}
