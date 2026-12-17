import { describe, expect, it } from 'vitest';

import type { PartnerCreditChangeView } from '../../credit-change/partner-credit-change-list.service';
import { maskPartnerCreditView } from '../../credit-change/partner-credit-mask';

const view = (over: Partial<PartnerCreditChangeView> = {}): PartnerCreditChangeView => ({
    id: 'u1',
    number: '1000000013',
    status: 'stale',
    partnerId: '7',
    currency: 'RUB',
    justification: 'Because the partner buys more',
    currentAmount: '5000.00',
    requestedAmount: '6000.00',
    currentTermDays: 60,
    requestedTermDays: 90,
    lines: [],
    statusReason: 'The counterparty limits exceed the partner amount by 300',
    statusReasonCode: 'CAP_EXCEEDED',
    statusReasonFacts: [{ figure: 'amount', capLevel: 'counterparty', exceededBy: 300 }],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    decidedAt: null,
    ...over,
});

describe('maskPartnerCreditView', () => {
    it('removes every figure and the excess of the facts, keeping number, status and justification', () => {
        const masked = maskPartnerCreditView(view());
        expect(masked).toMatchObject({
            number: '1000000013',
            status: 'stale',
            justification: 'Because the partner buys more',
            currentAmount: null,
            requestedAmount: null,
            currentTermDays: null,
            requestedTermDays: null,
        });
        expect(masked.statusReasonFacts).toEqual([
            { figure: 'amount', capLevel: 'counterparty', exceededBy: undefined },
        ]);
        expect(JSON.stringify(masked)).not.toContain('300');
    });

    it.each(['CAP_EXCEEDED', 'BASELINE_CHANGED'])('hides the text of a %s reason', code => {
        expect(maskPartnerCreditView(view({ statusReasonCode: code })).statusReason).toBeNull();
    });

    it('keeps a reason that carries no figure', () => {
        const masked = maskPartnerCreditView(
            view({
                statusReasonCode: 'PARTNER_RETIRED',
                statusReason: 'The partner is no longer active',
                statusReasonFacts: [],
            }),
        );
        expect(masked.statusReason).toBe('The partner is no longer active');
    });
});
