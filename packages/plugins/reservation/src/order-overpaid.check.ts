import type { Finding } from '@mivend/plugin-checks';

import type { OrderCheckSubject } from './order-check-subject';

export const ORDER_OVERPAID = 'order.overpaid';

// Rule text: docs/order-contracts.md. An unreported paid amount is unknown, never a finding.
export function evaluateOrderOverpaid(
    subject: Pick<OrderCheckSubject, 'totalWithTax' | 'paidAmountMinor'>,
): Finding[] {
    const { paidAmountMinor, totalWithTax } = subject;
    if (paidAmountMinor == null || paidAmountMinor <= totalWithTax) return [];
    return [
        {
            severity: 'warning',
            messageKey: 'order.overpaid.paid-above-total',
            facts: { paidAmountMinor, totalWithTax, overpaidMinor: paidAmountMinor - totalWithTax },
        },
    ];
}
