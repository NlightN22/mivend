import { Order } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { transitionApprovalState } from './approval-state';
import type { ApprovalEvent, ApprovalState } from './approval-state';

export async function writeOrderApprovalState(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: number | string,
    state: ApprovalState,
    reason: string | null,
    detail: string | null = null,
): Promise<void> {
    await connection.getRepository(ctx, Order).update(orderId, {
        customFields: { approvalState: state, approvalReason: reason, approvalDetail: detail },
    });
}

// A request for a new version of an order already waiting keeps it waiting.
export function stateAfter(current: ApprovalState, event: ApprovalEvent): ApprovalState {
    return event === 'requested' && current === 'AWAITING_APPROVAL'
        ? current
        : transitionApprovalState(current, event);
}
