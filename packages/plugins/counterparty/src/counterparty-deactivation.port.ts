import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

export type CounterpartyDeactivatedHandler = (
    ctx: RequestContext,
    counterpartyId: number,
) => Promise<void>;

// Lets a plugin that depends on this one react when the ERP stream leaves a counterparty inactive.
// The handler runs inside the stream's transaction; its failure fails the event so it is retried.
@Injectable()
export class CounterpartyDeactivationPort {
    private handler: CounterpartyDeactivatedHandler | null = null;

    register(handler: CounterpartyDeactivatedHandler): void {
        this.handler = handler;
    }

    async deactivated(ctx: RequestContext, counterpartyId: number): Promise<void> {
        await this.handler?.(ctx, counterpartyId);
    }
}
