import { Injectable } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export interface TransferRequestHandlers {
    enqueue: (ctx: RequestContext, transferId: number) => Promise<void>;
    cancel: (ctx: RequestContext, transferId: number) => Promise<void>;
}

// The approvals plugin registers how a submitted or cancelled transfer reaches the service; this plugin never imports it.
@Injectable()
export class TransferRequestPort {
    private handlers: TransferRequestHandlers | null = null;

    register(handlers: TransferRequestHandlers): void {
        this.handlers = handlers;
    }

    // Both run inside the caller's transaction, so the status and the outbox row commit together.
    enqueue(ctx: RequestContext, transferId: number): Promise<void> {
        return this.connected().enqueue(ctx, transferId);
    }

    cancel(ctx: RequestContext, transferId: number): Promise<void> {
        return this.connected().cancel(ctx, transferId);
    }

    private connected(): TransferRequestHandlers {
        if (!this.handlers) {
            throw new UserInputError('The approvals service is not connected on this instance');
        }
        return this.handlers;
    }
}
