export const DEFAULT_PREPAYMENT_RESERVE_DAYS = 3;
export const DEFAULT_PROFORMA_PAYMENT_TERM_DAYS = 3;
export const DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS = 180;
export const DEFAULT_DEFERRED_MAX_RESERVATION_DAYS = 14;

// Terms are derived: a credit limit and payment delay days together mean limit control, else prepayment.
export function isLimitControlled(counterparty: {
    creditLimit?: number | string | null;
    paymentDelayDays?: number | string | null;
}): boolean {
    return Number(counterparty.creditLimit) > 0 && Number(counterparty.paymentDelayDays) > 0;
}

export const PLACEMENT_KEY = 'placement' as const;
export const CREDIT_ACKNOWLEDGED_KEY = 'creditLimitAcknowledged' as const;
// Public payment metadata flag: the order waits for a manager before it goes to the ERP.
export const AWAITING_MANAGER_KEY = 'awaitingManagerConfirmation' as const;

// Card amount (kopecks) the customer saw; a different recomputed amount declines the payment with this code.
export const EXPECTED_AMOUNT_KEY = 'expectedAmountKopecks' as const;
export const CARD_AMOUNT_CHANGED_CODE = 'CARD_AMOUNT_CHANGED' as const;

// Stable codes stored in Order.approvalReason; the detail text goes to Order.approvalDetail.
export const APPROVAL_REASON_CODES = [
    'REQUEST_FAILED',
    'APPROVAL_REJECTED',
    'APPROVAL_RETURNED',
    'APPROVAL_CANCELLED',
    'PRICE_BELOW_FLOOR',
    'FLOOR_PRODUCT_WITHOUT_ERP_ID',
    'FLOOR_NO_MANAGER',
    'CREDIT_NO_MANAGER',
    'DISCOUNT_ABOVE_LIMIT',
    'DISCOUNT_PRODUCT_WITHOUT_ERP_ID',
    'DISCOUNT_NO_MANAGER',
] as const;
export type ApprovalReasonCode = (typeof APPROVAL_REASON_CODES)[number];

export const PAYMENT_FORMS = ['cash', 'bank-transfer', 'card'] as const;
export type PaymentForm = (typeof PAYMENT_FORMS)[number];

export type PlacementRoute = 'erp-now' | 'after-payment' | 'manager-confirmation';

// Stored in Payment.metadata[PLACEMENT_KEY] at checkout; read by reservation and the limit exposure query.
export interface PlacementMetadata {
    route: PlacementRoute;
    countsAgainstLimit: boolean;
    reserveDays: number | null;
    // The matrix case the order fell into (cash/bank transfer, limit not exceeded) and whether it held the order.
    confirmationCase?: string;
    confirmationHold?: boolean;
}

// Vendure PaymentMethod code per customer-facing form; the codes are fixed by the registered handlers.
export const PAYMENT_FORM_BY_METHOD_CODE: Record<string, PaymentForm> = {
    cash: 'cash',
    'offline-terms': 'bank-transfer',
    'online-stub': 'card',
};
