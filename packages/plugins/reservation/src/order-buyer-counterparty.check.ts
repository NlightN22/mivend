import type { Finding } from '@mivend/plugin-checks';

import type { OrderCheckSubject } from './order-check-subject';

export const ERP_BUYER_COUNTERPARTY_MISSING = 'erp.buyer-counterparty-missing';

// The ERP order is addressed to the buyer's counterparty; an order without a customer is skipped earlier.
export function evaluateBuyerCounterpartyMissing(
    subject: Pick<OrderCheckSubject, 'customerId' | 'buyerCounterpartyId'>,
): Finding[] {
    if (!subject.customerId || subject.buyerCounterpartyId) return [];
    return [
        {
            severity: 'error',
            messageKey: 'erp.export-data-missing.customer',
            facts: { reason: 'buyer-without-counterparty' },
        },
    ];
}
