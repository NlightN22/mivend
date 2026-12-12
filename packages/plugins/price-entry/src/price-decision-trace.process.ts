import type { Injector, OrderProcess, OrderState } from '@vendure/core';

import { PriceDecisionTraceService } from './price-decision-trace.service';

let traces: PriceDecisionTraceService;

// Confirmation is the first move from the cart or a draft to payment; the trace joins the same transaction, so a failure stops the transition.
export const priceDecisionTraceProcess: OrderProcess<OrderState> = {
    init(injector: Injector) {
        traces = injector.get(PriceDecisionTraceService);
    },
    async onTransitionEnd(fromState, toState, { ctx, order }) {
        if (fromState !== 'AddingItems' && fromState !== 'Draft') return;
        if (toState !== 'ArrangingPayment') return;
        await traces.capture(ctx, order.id);
    },
};
