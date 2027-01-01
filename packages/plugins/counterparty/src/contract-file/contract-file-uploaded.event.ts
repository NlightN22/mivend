import { RequestContext, VendureEvent } from '@vendure/core';

// A new scan or amendment file was stored; the verifier reads its QR code (#548 B1).
export class ContractFileUploadedEvent extends VendureEvent {
    constructor(
        public readonly ctx: RequestContext,
        public readonly fileUuid: string,
    ) {
        super();
    }
}
