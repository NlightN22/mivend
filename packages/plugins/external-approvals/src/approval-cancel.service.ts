import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import { SqlRequestCancelStore } from './request-cancel.store';

export const EDIT_CANCEL_REASON = 'The order was edited and no approval is required any more';
export const ORDER_CANCEL_REASON = 'The order was cancelled';

// Records the cancel intent only; the sender task performs the HTTP call.
@Injectable()
export class ApprovalCancelService {
    constructor(private readonly store: SqlRequestCancelStore) {}

    // The caller already holds the order approval lock.
    cancelOpen(
        ctx: RequestContext,
        orderId: number,
        reason: string,
        approvalType: string | null = null,
    ): Promise<void> {
        return this.store.markOpenForCancel(ctx, orderId, reason, approvalType);
    }
}
