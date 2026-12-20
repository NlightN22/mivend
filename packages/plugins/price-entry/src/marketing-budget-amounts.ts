import type { Order } from '@vendure/core';

import { documentRuleErpId, isPortalOrigin } from './ladder-rules';
import type { OrderLineTrace } from './order-discount.service';

// The discount money each winning portal rule gives the order, without VAT.
export function budgetAmounts(
    order: Order,
    traces: Map<string, OrderLineTrace>,
): Map<string, number> {
    const amounts = new Map<string, number>();
    for (const line of order.lines) {
        const trace = traces.get(String(line.id));
        const ruleId = trace?.winner?.ruleId;
        if (!trace || !ruleId || !isPortalOrigin(ruleId)) continue;
        const gross = (trace.basePrice - trace.customerPrice) * line.quantity;
        const net = line.listPriceIncludesTax
            ? Math.round((gross * 100) / (100 + line.taxRate))
            : gross;
        if (net <= 0) continue;
        const key = documentRuleErpId(ruleId);
        amounts.set(key, (amounts.get(key) ?? 0) + net);
    }
    return amounts;
}
