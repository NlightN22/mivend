import { describe, expect, it } from 'vitest';

import { outboxReason } from '../../components/exchange-health/outboxSkipReason';

describe('outboxReason', () => {
    it('translates the currency reason by code and passes unknown text through', () => {
        const t = (k: string): string => `t:${k}`;
        expect(
            outboxReason(
                'the recipient counterparty has no contract in the currency of the settlement',
                t,
            ),
        ).toBe('t:partnerRebate.outboxSkip.recipientContractCurrency');
        expect(outboxReason('something else', t)).toBe('something else');
    });
});
