import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export interface GrantRequestHandlers {
    enqueue: (ctx: RequestContext, grantRequestId: number) => Promise<void>;
}

// The approvals plugin registers how a filed grant request reaches the service; this plugin never imports it.
@Injectable()
export class GrantRequestPort {
    private handlers: GrantRequestHandlers | null = null;

    register(handlers: GrantRequestHandlers): void {
        this.handlers = handlers;
    }

    // Runs inside the caller's transaction, so the request row and the outbox row commit together.
    enqueue(ctx: RequestContext, grantRequestId: number): Promise<void> {
        if (!this.handlers) {
            throw new UserInputError('The approvals service is not connected on this instance');
        }
        return this.handlers.enqueue(ctx, grantRequestId);
    }
}
