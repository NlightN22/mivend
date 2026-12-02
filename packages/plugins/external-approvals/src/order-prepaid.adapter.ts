import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OrderPrepaidPortRegistry } from '@mivend/plugin-reservation';
import type { OrderPrepaidPort } from '@mivend/plugin-reservation';

import { OrderPaymentGuardService } from './order-payment-guard.service';

// Gives plugin-reservation the same prepayment determination the order send guard uses.
@Injectable()
export class OrderPrepaidAdapter implements OrderPrepaidPort, OnApplicationBootstrap {
    constructor(
        private readonly guard: OrderPaymentGuardService,
        private readonly registry: OrderPrepaidPortRegistry,
    ) {}

    onApplicationBootstrap(): void {
        this.registry.register(this);
    }

    isPrepaid(ctx: RequestContext, orderId: string): Promise<boolean> {
        return this.guard.isPrepaid(ctx, orderId);
    }
}
