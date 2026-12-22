import { Injectable, OnModuleInit } from '@nestjs/common';
import { OrderService, RequestContext, UserInputError } from '@vendure/core';
import { OrderLinesEditPortRegistry, type OrderLinesEditPort } from '@mivend/plugin-reservation';

import { MarketingBudgetService } from './marketing-budget.service';
import { PriceDecisionTraceService } from './price-decision-trace.service';

// A staff line edit of a confirmed order re-measures what it takes from budgeted activities, in the edit transaction under the order lock.
// Registered at module init so it runs before the proforma versioning port, which must see the final prices.
@Injectable()
export class OrderLinesEditBudgetAdapter implements OrderLinesEditPort, OnModuleInit {
    constructor(
        private readonly registry: OrderLinesEditPortRegistry,
        private readonly orders: OrderService,
        private readonly budgets: MarketingBudgetService,
        private readonly traces: PriceDecisionTraceService,
    ) {}

    onModuleInit(): void {
        this.registry.register(this);
    }

    async afterLinesEdited(ctx: RequestContext, orderId: string): Promise<void> {
        const order = await this.orders.findOne(ctx, orderId, [
            'lines',
            'lines.productVariant',
            'shippingLines',
            'surcharges',
        ]);
        if (!order) throw new UserInputError('Order not found');
        await this.budgets.rebook(ctx, order);
        await this.traces.capture(ctx, orderId);
    }
}
