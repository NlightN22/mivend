import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export interface PartnerCreditRequestHandlers {
    enqueue: (ctx: RequestContext, requestId: number) => Promise<void>;
}

// The approvals plugin registers how a filed request reaches the service; this plugin never imports it.
@Injectable()
export class PartnerCreditRequestPort {
    private handlers: PartnerCreditRequestHandlers | null = null;

    register(handlers: PartnerCreditRequestHandlers): void {
        this.handlers = handlers;
    }

    // Runs inside the caller's transaction, so the request row and the outbox row commit together.
    enqueue(ctx: RequestContext, requestId: number): Promise<void> {
        if (!this.handlers) {
            throw new UserInputError('The approvals service is not connected on this instance');
        }
        return this.handlers.enqueue(ctx, requestId);
    }
}
