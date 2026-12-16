import type { RequestContext } from '@vendure/core';

import { RebateOverlapError } from './rebate-overlap-types';

export interface RebateOverlapSender {
    enqueue(ctx: RequestContext, overlapUuid: string, initiatorErpId: string): Promise<void>;
}

// The approvals plugin registers itself here; without one an overlap cannot be approved and stays refused.
export class RebateOverlapApprovalPort {
    private sender: RebateOverlapSender | null = null;

    register(sender: RebateOverlapSender): void {
        this.sender = sender;
    }

    enqueue(ctx: RequestContext, overlapUuid: string, initiatorErpId: string): Promise<void> {
        if (!this.sender) throw new RebateOverlapError('APPROVAL_UNAVAILABLE');
        return this.sender.enqueue(ctx, overlapUuid, initiatorErpId);
    }
}
