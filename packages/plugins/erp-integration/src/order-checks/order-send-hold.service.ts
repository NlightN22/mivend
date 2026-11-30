import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { OrderChecksService } from '@mivend/plugin-reservation';

export const HELD_SKIP_REASON = 'held by an order check policy (pre-send-to-erp)';

// `hold` at pre-send-to-erp stops the send and nobody can waive it; a failing check holds too (fail closed).
@Injectable()
export class OrderSendHoldService {
    constructor(private orderChecks: OrderChecksService) {}

    async isHeld(ctx: RequestContext, orderId: string): Promise<boolean> {
        try {
            const { strongestConsequence } = await this.orderChecks.run(
                ctx,
                orderId,
                'pre-send-to-erp',
            );
            return strongestConsequence === 'hold' || strongestConsequence === 'block';
        } catch (error) {
            this.orderChecks.recordFailure(orderId, 'pre-send-to-erp', error);
            return true;
        }
    }
}
