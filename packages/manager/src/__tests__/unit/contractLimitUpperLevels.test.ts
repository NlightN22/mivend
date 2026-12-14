import { describe, expect, it } from 'vitest';

import { partnerCreditLink } from '../../api/contractLimitUpperLevels';
import { prefillFromQuery } from '../../api/partnerCreditRules';

const step = {
    blockedBy: null,
    partnerId: '5',
    requiredAmount: '2400.00',
    requiredTermDays: null,
    openRequestNumber: null,
};

describe('partner credit hand-over from a contract request', () => {
    it('carries the needed figures to the partner card and back into its form', () => {
        const link = partnerCreditLink(step)!;
        expect(link).toEqual({
            path: '/partners/5',
            query: { tab: 'finance', creditAmount: '2400' },
        });
        expect(prefillFromQuery(link.query)).toEqual({ amount: '2400' });
    });

    it('has no link for a partner the caller may not see, and no prefill without figures', () => {
        expect(partnerCreditLink({ ...step, partnerId: null })).toBeNull();
        expect(prefillFromQuery({ tab: 'finance' })).toBeNull();
    });
});
