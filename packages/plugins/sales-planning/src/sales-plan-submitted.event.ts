import { RequestContext, VendureEvent } from '@vendure/core';

// Published after the submit committed; a sweep covers a lost event, so the request is never missed.
export class SalesPlanSubmittedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly versionId: number,
    ) {
        super();
    }
}
