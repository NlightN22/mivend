import { adminApi } from './client';
import {
    OrderPrepaymentApprovalDocument,
    RequestOrderPrepaymentApprovalDocument,
} from './generated/graphql';
import type { StatusBadgeVariant } from '@mivend/ui-kit';

export interface PrepaymentApproval {
    canRequest: boolean;
    state: string | null;
}

export async function fetchPrepaymentApproval(orderId: string): Promise<PrepaymentApproval> {
    const data = await adminApi(OrderPrepaymentApprovalDocument, { orderId });
    return data.orderPrepaymentApproval;
}

export async function requestPrepaymentApproval(orderId: string): Promise<PrepaymentApproval> {
    const data = await adminApi(RequestOrderPrepaymentApprovalDocument, { orderId });
    return data.requestOrderPrepaymentApproval;
}

const STATES = ['waiting', 'approved', 'rejected'] as const;

export function prepaymentStateKey(state: string | null): string | null {
    return state && (STATES as readonly string[]).includes(state)
        ? `externalApprovals.prepayment.state.${state}`
        : null;
}

export function prepaymentStateVariant(state: string | null): StatusBadgeVariant {
    if (state === 'approved') return 'success';
    return state === 'rejected' ? 'danger' : 'warning';
}

export function isPrepaymentRequestShown(
    view: PrepaymentApproval | null,
    canConfirm: boolean,
): boolean {
    return !!view && view.canRequest && !view.state && canConfirm;
}
