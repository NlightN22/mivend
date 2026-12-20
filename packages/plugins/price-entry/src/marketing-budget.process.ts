import type { Injector, OrderProcess, OrderState } from '@vendure/core';

import { MarketingBudgetService } from './marketing-budget.service';

// The storefront words it (`cartErrors.promotionBudgetPriceChanged`).
export const BUDGET_PRICE_CHANGED_CODE = 'error.marketing-budget-price-changed';

let budgets: MarketingBudgetService;

const isConfirmation = (from: OrderState, to: OrderState): boolean =>
    to === 'ArrangingPayment' && (from === 'AddingItems' || from === 'Draft');

// Checked before confirmation and booked after it, before the decision trace, in one transaction.
export const marketingBudgetProcess: OrderProcess<OrderState> = {
    init(injector: Injector) {
        budgets = injector.get(MarketingBudgetService);
    },
    // A refusal is an error result, not a throw: the recalculated cart is committed for the customer to see.
    async onTransitionStart(fromState, toState, { ctx, order }) {
        if (!isConfirmation(fromState, toState)) return;
        if (await budgets.check(ctx, order)) return BUDGET_PRICE_CHANGED_CODE;
    },
    async onTransitionEnd(fromState, toState, { ctx, order }) {
        if (toState === 'Cancelled') await budgets.release(ctx, order.id);
        else if (toState === 'AddingItems' && fromState === 'ArrangingPayment')
            await budgets.forget(ctx, order.id);
        else if (isConfirmation(fromState, toState)) await budgets.book(ctx, order);
    },
};
