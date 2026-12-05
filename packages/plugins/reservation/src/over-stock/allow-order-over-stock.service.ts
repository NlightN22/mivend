import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { GlobalSettingsService, RequestContextService } from '@vendure/core';

export const BACKORDER_THRESHOLD = -1_000_000_000;

// Ordering above stock is allowed (docs/order-flow.md "Ordering above stock"): core's back-order threshold
// lifts its own cart and checkout caps; the `order.warehouse-stock` cart policy is the control.
@Injectable()
export class AllowOrderOverStockService implements OnApplicationBootstrap {
    constructor(
        private settings: GlobalSettingsService,
        private requestContextService: RequestContextService,
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const current = await this.settings.getSettings(ctx);
        if (current.outOfStockThreshold === BACKORDER_THRESHOLD) return;
        await this.settings.updateSettings(ctx, { outOfStockThreshold: BACKORDER_THRESHOLD });
    }
}
