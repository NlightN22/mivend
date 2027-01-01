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

describe('outboxReason, every settlement reason', () => {
    const t = (k: string): string => `t:${k}`;
    it.each([
        ['no unambiguous recipient counterparty of the bonus', 'recipientUnknown'],
        ['no organization in the contracts of the partner', 'noOrganization'],
        ['the settlement has no lines', 'noLines'],
        ['no organization has an amount to pay', 'noAmountToPay'],
        ['the partner had no counterparty in the period', 'noPartnerCounterparty'],
        [
            'a line of the settlement cannot be assigned to one organization of its contracts',
            'lineUnassigned',
        ],
        ['no rebate settlement 11111111-1111-4111-8111-111111111111', 'settlementMissing'],
    ])('%s', (text, code) => {
        expect(outboxReason(text, t)).toBe(`t:partnerRebate.outboxSkip.${code}`);
    });
});
