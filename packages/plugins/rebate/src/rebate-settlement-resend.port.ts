import type { RequestContext } from '@vendure/core';

import { RebateReviewError } from './rebate-review-error';

export interface RebateSettlementResendSender {
    // Queues the already sent event again; false when none was ever sent.
    requeue(ctx: RequestContext, settlementUuid: string): Promise<boolean>;
}

// The exchange plugin registers itself here; without one nothing can be sent again.
export class RebateSettlementResendPort {
    private sender: RebateSettlementResendSender | null = null;

    register(sender: RebateSettlementResendSender): void {
        this.sender = sender;
    }

    requeue(ctx: RequestContext, settlementUuid: string): Promise<boolean> {
        if (!this.sender) throw new RebateReviewError('EXCHANGE_UNAVAILABLE');
        return this.sender.requeue(ctx, settlementUuid);
    }
}
