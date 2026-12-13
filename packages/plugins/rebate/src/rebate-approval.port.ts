import type { RequestContext } from '@vendure/core';

import { RebateAgreementError } from './rebate-agreement.service';

export interface RebateApprovalSender {
    enqueue(ctx: RequestContext, agreementUuid: string, initiatorErpId: string): Promise<void>;
}

// The approvals plugin registers itself here; without one an agreement cannot be sent for approval.
export class RebateApprovalPort {
    private sender: RebateApprovalSender | null = null;

    register(sender: RebateApprovalSender): void {
        this.sender = sender;
    }

    enqueue(ctx: RequestContext, agreementUuid: string, initiatorErpId: string): Promise<void> {
        if (!this.sender) throw new RebateAgreementError('APPROVAL_UNAVAILABLE');
        return this.sender.enqueue(ctx, agreementUuid, initiatorErpId);
    }
}
