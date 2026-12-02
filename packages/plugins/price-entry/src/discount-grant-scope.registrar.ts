import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ApprovalScopeRegistry } from '@mivend/plugin-approval-workflow';

import { DISCOUNT_GRANT_REQUEST_TYPE } from './discount-grant.types';

@Injectable()
export class DiscountGrantScopeRegistrar implements OnApplicationBootstrap {
    constructor(private readonly registry: ApprovalScopeRegistry) {}

    onApplicationBootstrap(): void {
        // Discount grants are company-wide policy, gated by price type only.
        this.registry.register(DISCOUNT_GRANT_REQUEST_TYPE, null);
    }
}
