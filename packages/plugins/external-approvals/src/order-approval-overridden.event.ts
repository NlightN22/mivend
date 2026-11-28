import { RequestContext, VendureEvent } from '@vendure/core';

// Published after a staff confirmation turned NEEDS_MANAGER_DECISION into APPROVED (at-least-once).
export class OrderApprovalOverriddenEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly orderId: number,
    ) {
        super();
    }
}
