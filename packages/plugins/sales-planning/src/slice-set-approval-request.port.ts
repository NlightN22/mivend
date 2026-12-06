import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export type SliceSetApprovalEnqueuer = (ctx: RequestContext, approvalId: number) => Promise<void>;

// The approvals plugin registers how a request becomes an outbox row; this plugin never imports it.
@Injectable()
export class SliceSetApprovalRequestPort {
    private enqueuer: SliceSetApprovalEnqueuer | null = null;

    register(enqueuer: SliceSetApprovalEnqueuer): void {
        this.enqueuer = enqueuer;
    }

    // Called inside the request transaction, so the request and its outbox row commit together.
    async enqueue(ctx: RequestContext, approvalId: number): Promise<void> {
        if (!this.enqueuer) {
            throw new UserInputError('The approvals service is not connected on this instance');
        }
        await this.enqueuer(ctx, approvalId);
    }
}
