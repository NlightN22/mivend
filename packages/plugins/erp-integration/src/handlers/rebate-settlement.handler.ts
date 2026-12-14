import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { RebateTransferStatusService } from '@mivend/plugin-rebate';

import { NonRetryableInboundError } from '../non-retryable-inbound-error';
import { toTransferFact } from '../rebate-settlement-message';
import { inboundApplied, inboundNoop } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';

// Applies the ERP's facts about a sent rebate settlement to its transfer status (docs/rebate.md).
// Order and redelivery safety live in RebateTransferStatusService, under the settlement lock.
@Injectable()
export class RebateSettlementHandler implements InboundStreamHandler {
    constructor(private readonly transferStatus: RebateTransferStatusService) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const fact = toTransferFact(payload);
        if (!fact) {
            throw new NonRetryableInboundError(`rebate-settlement ${entityId}: not a valid fact`);
        }
        const outcome = await this.transferStatus.apply(ctx, entityId, fact);
        switch (outcome) {
            case 'applied':
                return inboundApplied();
            case 'ignored':
                return inboundNoop(`rebate-settlement ${entityId}: ${fact.type} is not newer`);
            case 'unknown-settlement':
                return inboundNoop(`rebate-settlement ${entityId}: unknown settlement`);
        }
    }
}
