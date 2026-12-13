import { RequestContext, VendureEvent } from '@vendure/core';

// Published after the settlement transaction commits; the exchange plugin reacts by queueing the outbound event.
export class RebateSettlementCreatedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly settlementUuid: string,
    ) {
        super();
    }
}
