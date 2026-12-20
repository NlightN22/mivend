import { Injectable, OnModuleInit } from '@nestjs/common';
import { ShortReservationRepricer } from '@mivend/plugin-reservation';

import { MarketingBudgetService } from './marketing-budget.service';
import { PriceDecisionTraceService } from './price-decision-trace.service';

// The stored decisions are what a placed order shows, so a reprice writes a new set in its transaction.
@Injectable()
export class OrderRepricedTraceRegistrar implements OnModuleInit {
    constructor(
        private repricer: ShortReservationRepricer,
        private traces: PriceDecisionTraceService,
        private budgets: MarketingBudgetService,
    ) {}

    onModuleInit(): void {
        // The budget is settled first: it may take an activity off the order, and the trace records the result.
        this.repricer.onRepriced(async (ctx, orderId, order) => {
            await this.budgets.rebook(ctx, order);
            await this.traces.capture(ctx, orderId);
        });
    }
}
