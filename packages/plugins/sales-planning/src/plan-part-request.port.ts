import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export type PlanPartEnqueuer = (ctx: RequestContext, partId: number) => Promise<void>;

// The approvals plugin registers how a submitted part becomes an outbox row; this plugin never imports it.
@Injectable()
export class PlanPartRequestPort {
    private enqueuer: PlanPartEnqueuer | null = null;

    register(enqueuer: PlanPartEnqueuer): void {
        this.enqueuer = enqueuer;
    }

    // Called inside the submit transaction, so the part status and its request row commit together.
    async enqueue(ctx: RequestContext, partId: number): Promise<void> {
        if (!this.enqueuer) {
            throw new UserInputError('The approvals service is not connected on this instance');
        }
        await this.enqueuer(ctx, partId);
    }
}
