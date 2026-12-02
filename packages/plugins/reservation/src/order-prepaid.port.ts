import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

// plugin-reservation cannot import external-approvals (it depends on this plugin), so the
// order-send guard's prepayment determination arrives through this port.
export interface OrderPrepaidPort {
    isPrepaid(ctx: RequestContext, orderId: string): Promise<boolean>;
}

@Injectable()
export class OrderPrepaidPortRegistry {
    private port: OrderPrepaidPort | undefined;

    register(port: OrderPrepaidPort): void {
        this.port = port;
    }

    // Without a registered port the order is not prepaid: the stricter ceiling applies.
    async isPrepaid(ctx: RequestContext, orderId: string): Promise<boolean> {
        return this.port ? this.port.isPrepaid(ctx, orderId) : false;
    }
}
