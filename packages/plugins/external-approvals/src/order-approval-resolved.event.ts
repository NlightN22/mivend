import { RequestContext, VendureEvent } from '@vendure/core';
import type { ApprovalResultOutcome } from './approval-event';

// Published after the result transaction commits; subscribers must treat it as at-least-once.
export class OrderApprovalResolvedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly orderId: number,
        public readonly orderUuid: string,
        public readonly outcome: ApprovalResultOutcome,
        public readonly approvalType: string,
    ) {
        super();
    }
}
