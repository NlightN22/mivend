import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export type PlanCancellationEnqueuer = (
    ctx: RequestContext,
    cancellationId: number,
) => Promise<void>;

// The approvals plugin registers how a cancellation becomes an outbox row; this plugin never imports it.
@Injectable()
export class PlanCancellationRequestPort {
    private enqueuer: PlanCancellationEnqueuer | null = null;

    register(enqueuer: PlanCancellationEnqueuer): void {
        this.enqueuer = enqueuer;
    }

    // Called inside the request transaction, so the cancellation and its request row commit together.
    async enqueue(ctx: RequestContext, cancellationId: number): Promise<void> {
        if (!this.enqueuer) {
            throw new UserInputError('The approvals service is not connected on this instance');
        }
        await this.enqueuer(ctx, cancellationId);
    }
}
