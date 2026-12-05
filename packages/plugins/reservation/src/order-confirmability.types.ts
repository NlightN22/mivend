export const ORDER_CONFIRM_BLOCKERS = [
    'APPROVAL_PENDING',
    'APPROVAL_NOT_PASSED',
    'ERP_REGISTERED',
    'EXTERNAL_ORDER',
    'NO_LINES',
    'CANCELLED',
    'ALREADY_PROCESSED',
    'HELD_BY_CHECKS',
    'CHECKS_UNAVAILABLE',
    'INVALID_MULTIPLICITY',
    'ERP_COUNTERPARTY_MISSING',
    'ERP_CONTRACT_MISSING',
    'ERP_LINE_DATA_MISSING',
    'TERM_REQUEST_OPEN',
    'NO_ERP_USER',
] as const;

export type OrderConfirmBlocker = (typeof ORDER_CONFIRM_BLOCKERS)[number];

export interface OrderConfirmability {
    allowed: boolean;
    reasons: OrderConfirmBlocker[];
}
