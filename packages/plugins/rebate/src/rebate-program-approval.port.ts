import type { RequestContext } from '@vendure/core';

import { RebateProgramError } from './rebate-program-error';

// state: 'waiting', the outcome of the result, 'invalidated' or 'failed' (the request never reached an approver).
export interface RebateProgramApprovalAttempt {
    version: number;
    state: string;
    comment: string | null;
    detail: string | null;
}

export interface RebateProgramApprovalSender {
    enqueue(ctx: RequestContext, programUuid: string, initiatorErpId: string): Promise<void>;
    lastAttempt(
        ctx: RequestContext,
        programUuid: string,
    ): Promise<RebateProgramApprovalAttempt | null>;
}

// The approvals plugin registers itself here; without one a program cannot be sent for approval.
export class RebateProgramApprovalPort {
    private sender: RebateProgramApprovalSender | null = null;

    register(sender: RebateProgramApprovalSender): void {
        this.sender = sender;
    }

    enqueue(ctx: RequestContext, programUuid: string, initiatorErpId: string): Promise<void> {
        if (!this.sender) throw new RebateProgramError('APPROVAL_UNAVAILABLE');
        return this.sender.enqueue(ctx, programUuid, initiatorErpId);
    }

    async lastAttempt(
        ctx: RequestContext,
        programUuid: string,
    ): Promise<RebateProgramApprovalAttempt | null> {
        return this.sender ? this.sender.lastAttempt(ctx, programUuid) : null;
    }
}
