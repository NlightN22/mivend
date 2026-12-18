import { RequestContext, VendureEvent } from '@vendure/core';

// The stored prices changed because a reservation secured less than was ordered; for notification and reissue.
export class OrderRepricedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly orderId: string,
        public readonly orderCode: string,
        public readonly previousTotalWithTax: number,
        public readonly totalWithTax: number,
    ) {
        super();
    }
}
