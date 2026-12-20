import type { RequestContext } from '@vendure/core';

import { RebateProgramError } from './rebate-program-error';

export interface RebateParticipationFiling {
    participationUuid: string;
    initiatorErpId: string;
}

export interface RebateParticipationApprovalSender {
    enqueue(ctx: RequestContext, filing: RebateParticipationFiling): Promise<void>;
    // Cancels the pending request in the approvals service, inside the caller's transaction.
    withdraw(ctx: RequestContext, participationUuid: string): Promise<void>;
}

// The approvals plugin registers itself here; without one a partner cannot rejoin.
export class RebateParticipationApprovalPort {
    private sender: RebateParticipationApprovalSender | null = null;

    register(sender: RebateParticipationApprovalSender): void {
        this.sender = sender;
    }

    enqueue(ctx: RequestContext, filing: RebateParticipationFiling): Promise<void> {
        if (!this.sender) throw new RebateProgramError('APPROVAL_UNAVAILABLE');
        return this.sender.enqueue(ctx, filing);
    }

    withdraw(ctx: RequestContext, participationUuid: string): Promise<void> {
        return this.sender?.withdraw(ctx, participationUuid) ?? Promise.resolve();
    }
}
