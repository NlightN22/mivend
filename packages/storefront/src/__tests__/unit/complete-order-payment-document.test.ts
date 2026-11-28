import { describe, expect, it } from 'vitest';

import { CompleteOrderPaymentDocument } from '../../api/generated/graphql';

describe('CompleteOrderPayment document', () => {
    it('selects the decline message, which carries the no-assigned-manager code', () => {
        expect(String(CompleteOrderPaymentDocument)).toContain('paymentErrorMessage');
    });
});
