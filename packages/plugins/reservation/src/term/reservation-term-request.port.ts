import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export interface ReservationTermRequestHandlers {
    enqueue: (ctx: RequestContext, requestId: number) => Promise<void>;
    withdraw: (ctx: RequestContext, requestId: number, version: number) => Promise<void>;
}

// The approvals plugin registers how a filed term reaches the service; this plugin never imports it.
@Injectable()
export class ReservationTermRequestPort {
    private handlers: ReservationTermRequestHandlers | null = null;

    register(handlers: ReservationTermRequestHandlers): void {
        this.handlers = handlers;
    }

    // Runs inside the caller's transaction, so the document and the outbox row commit together.
    enqueue(ctx: RequestContext, requestId: number): Promise<void> {
        if (!this.handlers) {
            throw new UserInputError('The approvals service is not connected on this instance');
        }
        return this.handlers.enqueue(ctx, requestId);
    }

    // An instance with no approvals service never filed anything to withdraw.
    async withdraw(ctx: RequestContext, requestId: number, version: number): Promise<void> {
        await this.handlers?.withdraw(ctx, requestId, version);
    }
}
