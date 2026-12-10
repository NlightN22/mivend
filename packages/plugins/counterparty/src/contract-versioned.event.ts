import { RequestContext, VendureEvent } from '@vendure/core';

// One per committed change of a contract's version; the version is the counter after the change.
export class ContractVersionedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly contractUuid: string,
        public readonly version: number,
    ) {
        super();
    }
}
