import type { Injector, OrderProcess, OrderState } from '@vendure/core';

import { MarketingBudgetService } from './marketing-budget.service';

let budgets: MarketingBudgetService;

// Booked at the same moment the decision trace is written, before it, in the transition's transaction.
export const marketingBudgetProcess: OrderProcess<OrderState> = {
    init(injector: Injector) {
        budgets = injector.get(MarketingBudgetService);
    },
    async onTransitionEnd(fromState, toState, { ctx, order }) {
        if (toState === 'Cancelled') await budgets.release(ctx, order.id);
        else if (toState === 'AddingItems' && fromState === 'ArrangingPayment')
            await budgets.forget(ctx, order.id);
        else if (
            toState === 'ArrangingPayment' &&
            (fromState === 'AddingItems' || fromState === 'Draft')
        )
            await budgets.confirm(ctx, order);
    },
};
