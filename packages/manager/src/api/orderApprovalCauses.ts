import { adminApi } from './client';
import { OrderApprovalCausesDocument } from './generated/graphql';
import { workKindLabelKey } from './workTaskLabels';

export interface OrderApprovalCause {
    approvalType: string;
    causes: string[];
}

const CAUSE_CODES: readonly string[] = [
    'limit-exceeded',
    'overdue',
    'prepayment',
    'not-limit-controlled',
    'unassessable',
];

export async function fetchOrderApprovalCauses(orderId: string): Promise<OrderApprovalCause[]> {
    const result = await adminApi(OrderApprovalCausesDocument, { orderId });
    return result.orderApprovalCauses;
}

export function approvalCauseLabelKey(code: string): string {
    return `orderDetail.approvalCauses.cause.${CAUSE_CODES.includes(code) ? code : 'unknown'}`;
}

export function approvalKindLabelKey(approvalType: string): string {
    return workKindLabelKey(approvalType) ?? 'orderDetail.approvalCauses.kindUnknown';
}
