import { RequestContext, VendureEvent } from '@vendure/core';

// Published when a confirmed settlement has something to pay; the exchange plugin queues the outbound event after the commit.
export class RebateSettlementConfirmedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly settlementUuid: string,
    ) {
        super();
    }
}
