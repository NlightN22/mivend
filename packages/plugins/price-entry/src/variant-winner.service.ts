import { Injectable } from '@nestjs/common';
import {
    ActiveOrderService,
    Order,
    ProductVariantService,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';

import { OrderDiscountService } from './order-discount.service';
import { winnerRowOf, type WinnerRow } from './price-explanation';
import { PriceResolutionService } from './price-resolution.service';
import { PriceTraceCollector, toLineTrace, type LineTrace } from './price-trace';

@Injectable()
export class VariantWinnerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly activeOrders: ActiveOrderService,
        private readonly orderDiscounts: OrderDiscountService,
        private readonly priceResolution: PriceResolutionService,
        private readonly variants: ProductVariantService,
    ) {}

    // A cart line is priced with its order (quantity ladder, promo, counterparty rules); without one, the catalog price.
    async winnerFor(ctx: RequestContext, variantId: string): Promise<WinnerRow | null> {
        const inCart = await this.inActiveOrder(ctx, variantId);
        if (inCart) return winnerRowOf(inCart);
        const variant = await this.variants.findOne(ctx, variantId);
        if (!variant?.enabled) return null;
        const collector = new PriceTraceCollector();
        const { customerPrice } = await this.priceResolution.resolve(ctx, variantId, undefined, {
            trace: collector,
        });
        const trace = toLineTrace(collector, customerPrice);
        return trace ? winnerRowOf(trace) : null;
    }

    private async inActiveOrder(ctx: RequestContext, variantId: string): Promise<LineTrace | null> {
        const active = await this.activeOrders.getActiveOrder(ctx, undefined);
        if (!active) return null;
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: active.id }, relations: ['lines'] });
        const line = order?.lines.find(l => String(l.productVariantId) === variantId);
        if (!order || !line) return null;
        return (await this.orderDiscounts.traceFor(ctx, order)).get(String(line.id)) ?? null;
    }
}
