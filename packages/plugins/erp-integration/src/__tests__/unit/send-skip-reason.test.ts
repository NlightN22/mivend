import { describe, expect, it } from 'vitest';
import { CREDIT_SKIP_REASON } from '@mivend/plugin-external-approvals';

import { APPROVAL_SKIP_REASON } from '../../order-checks/approval-send-hold';
import { PAYMENT_SKIP_REASON } from '../../order-checks/payment-send-hold';
import { approvalSkipReason } from '../../order-checks/send-skip-reason';

describe('approvalSkipReason', () => {
    it.each([
        [['order.price-approval', 'order.credit-approval'], APPROVAL_SKIP_REASON],
        [['order.discount-approval'], APPROVAL_SKIP_REASON],
        [['order.credit-approval', 'order.prepayment-unpaid'], CREDIT_SKIP_REASON],
        [['order.prepayment-unpaid'], PAYMENT_SKIP_REASON],
        [['delivery.freight-trading-point'], null],
        [[], null],
    ])('%j', (codes, reason) => {
        expect(approvalSkipReason(new Set(codes))).toBe(reason);
    });
});
