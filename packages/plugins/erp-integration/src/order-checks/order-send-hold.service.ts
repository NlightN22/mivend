import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { OrderChecksService } from '@mivend/plugin-reservation';

export const HELD_SKIP_REASON = 'held by an order check policy (pre-send-to-erp)';

export interface SendHolds {
    codes: ReadonlySet<string>;
    // A check that failed to run holds the order too (fail closed).
    failed: boolean;
}

// `hold` at pre-send-to-erp stops the send and nobody can waive it.
@Injectable()
export class OrderSendHoldService {
    constructor(private orderChecks: OrderChecksService) {}

    async holds(ctx: RequestContext, orderId: string): Promise<SendHolds> {
        try {
            const { findings } = await this.orderChecks.run(ctx, orderId, 'pre-send-to-erp');
            const codes = findings
                .filter(f => f.consequence === 'hold' || f.consequence === 'block')
                .map(f => f.checkCode);
            return { codes: new Set(codes), failed: false };
        } catch (error) {
            this.orderChecks.recordFailure(orderId, 'pre-send-to-erp', error);
            return { codes: new Set(), failed: true };
        }
    }
}
