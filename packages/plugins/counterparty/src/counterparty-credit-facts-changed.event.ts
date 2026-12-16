import { RequestContext, VendureEvent } from '@vendure/core';

// A balance, payment or overdue fact of a counterparty changed; published for the ERP id, delivered after commit.
export class CounterpartyCreditFactsChangedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly erpId: string,
    ) {
        super();
    }
}
