import {
    CREDIT_SKIP_REASON,
    ORDER_CREDIT_APPROVAL,
    ORDER_DISCOUNT_APPROVAL,
    ORDER_PREPAYMENT_UNPAID,
    ORDER_PRICE_APPROVAL,
} from '@mivend/plugin-external-approvals';

import { APPROVAL_SKIP_REASON } from './approval-send-hold';
import { PAYMENT_SKIP_REASON } from './payment-send-hold';

// Order matters: the first holding check names the skipped row; the redrive and request sweeps read the reason.
const REASONS: Array<[string, string]> = [
    [ORDER_PRICE_APPROVAL, APPROVAL_SKIP_REASON],
    [ORDER_DISCOUNT_APPROVAL, APPROVAL_SKIP_REASON],
    [ORDER_CREDIT_APPROVAL, CREDIT_SKIP_REASON],
    [ORDER_PREPAYMENT_UNPAID, PAYMENT_SKIP_REASON],
];

export function approvalSkipReason(held: ReadonlySet<string>): string | null {
    return REASONS.find(([code]) => held.has(code))?.[1] ?? null;
}
