export const DEFAULT_PREPAYMENT_RESERVE_DAYS = 3;
export const DEFAULT_PROFORMA_PAYMENT_TERM_DAYS = 3;

export const PLACEMENT_KEY = 'placement' as const;
export const CREDIT_ACKNOWLEDGED_KEY = 'creditLimitAcknowledged' as const;
// Public payment metadata flag: the order waits for a manager before it goes to the ERP.
export const AWAITING_MANAGER_KEY = 'awaitingManagerConfirmation' as const;

// Card amount (kopecks) the customer saw; a different recomputed amount declines the payment with this code.
export const EXPECTED_AMOUNT_KEY = 'expectedAmountKopecks' as const;
export const CARD_AMOUNT_CHANGED_CODE = 'CARD_AMOUNT_CHANGED' as const;

// An over-limit order of a customer without an assigned manager is declined at placement with this code.
export const NO_ASSIGNED_MANAGER_CODE = 'NO_ASSIGNED_MANAGER' as const;

// Stored in Order.approvalReason when a manager approved an order the external approval had not approved.
export const MANAGER_OVERRIDE_APPROVAL_CODE = 'MANAGER_OVERRIDE' as const;

// Stable codes stored in Order.approvalReason; the detail text goes to Order.approvalDetail.
export const APPROVAL_REASON_CODES = [
    'REQUEST_FAILED',
    'APPROVAL_REJECTED',
    'APPROVAL_RETURNED',
    'APPROVAL_CANCELLED',
    'PRICE_BELOW_FLOOR',
    MANAGER_OVERRIDE_APPROVAL_CODE,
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
