import type { RequestContext } from '@vendure/core';

import { RebateReviewError } from './rebate-review-error';

export interface RebateSettlementFiling {
    settlementUuid: string;
    initiatorErpId: string;
}

export interface RebateSettlementApprovalSender {
    enqueue(ctx: RequestContext, filing: RebateSettlementFiling): Promise<void>;
}

// The approvals plugin registers itself here; without one a settlement cannot be sent for approval.
export class RebateSettlementApprovalPort {
    private sender: RebateSettlementApprovalSender | null = null;

    register(sender: RebateSettlementApprovalSender): void {
        this.sender = sender;
    }

    enqueue(ctx: RequestContext, filing: RebateSettlementFiling): Promise<void> {
        if (!this.sender) throw new RebateReviewError('APPROVAL_UNAVAILABLE');
        return this.sender.enqueue(ctx, filing);
    }
}
