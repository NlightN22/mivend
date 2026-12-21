import type { RequestContext } from '@vendure/core';

import { RebateAgreementError } from './rebate-agreement.service';

// A request for another recipient carries the same agreement under its own document id.
export interface RecipientChangeFiling {
    uuid: string;
    counterpartyId: number;
}

export interface RebateApprovalSender {
    enqueue(
        ctx: RequestContext,
        agreementUuid: string,
        initiatorErpId: string,
        change?: RecipientChangeFiling,
    ): Promise<void>;
}

// The approvals plugin registers itself here; without one an agreement cannot be sent for approval.
export class RebateApprovalPort {
    private sender: RebateApprovalSender | null = null;

    register(sender: RebateApprovalSender): void {
        this.sender = sender;
    }

    enqueue(
        ctx: RequestContext,
        agreementUuid: string,
        initiatorErpId: string,
        change?: RecipientChangeFiling,
    ): Promise<void> {
        if (!this.sender) throw new RebateAgreementError('APPROVAL_UNAVAILABLE');
        return this.sender.enqueue(ctx, agreementUuid, initiatorErpId, change);
    }
}
