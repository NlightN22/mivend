import { describe, expect, it } from 'vitest';

import {
    buildPartnerCreditInput,
    formFor,
    formProblems,
    partnerStaleParts,
} from '../../api/partnerCreditRules';

const current = { amount: '5000.00', termDays: 60 };

describe('partner credit rules', () => {
    it('prefills the form with the stored figures and leaves a missing one empty', () => {
        expect(formFor(current)).toEqual({ amount: '5000', days: '60' });
        expect(formFor({ amount: null, termDays: null })).toEqual({ amount: '', days: '' });
    });

    it('sends only the figure that differs and nothing when nothing changed', () => {
        expect(
            buildPartnerCreditInput('7', { amount: '5000', days: '60' }, current, null),
        ).toBeNull();
        expect(
            buildPartnerCreditInput('7', { amount: '6000', days: '60' }, current, 'why'),
        ).toEqual({
            partnerId: '7',
            requestedAmount: '6000',
            requestedTermDays: null,
            justification: 'why',
        });
        expect(
            buildPartnerCreditInput('7', { amount: '5000', days: '90' }, current, null),
        ).toMatchObject({
            requestedAmount: null,
            requestedTermDays: 90,
        });
    });

    it('treats a first figure as a change and an emptied field as no change', () => {
        const empty = { amount: null, termDays: null };
        expect(buildPartnerCreditInput('7', { amount: '1', days: '' }, empty, null)).toMatchObject({
            requestedAmount: '1',
        });
        expect(buildPartnerCreditInput('7', { amount: '', days: '' }, current, null)).toBeNull();
    });

    it('refuses bad amounts and days', () => {
        expect(formProblems({ amount: '-1', days: '1.5' })).toEqual(['amount', 'days']);
        expect(formProblems({ amount: '10.255', days: '36501' })).toEqual(['amount', 'days']);
        expect(formProblems({ amount: '0', days: '0' })).toEqual([]);
        expect(buildPartnerCreditInput('7', { amount: 'x', days: '60' }, current, null)).toBeNull();
    });

    it('maps stale codes to translation keys and leaves an unknown code to the stored text', () => {
        expect(
            partnerStaleParts({ statusReasonCode: 'PARTNER_RETIRED', statusReasonFacts: null }),
        ).toEqual([
            { key: 'partners.credit.change.stale.PARTNER_RETIRED', excess: null, money: false },
        ]);
        expect(
            partnerStaleParts({
                statusReasonCode: 'CAP_EXCEEDED',
                statusReasonFacts: [
                    {
                        figure: 'amount',
                        capLevel: 'counterparty',
                        exceededBy: 300,
                        contractNumber: null,
                    },
                ],
            }),
        ).toEqual([
            { key: 'partners.credit.change.stale.CAP_EXCEEDED.amount', excess: 300, money: true },
        ]);
        expect(
            partnerStaleParts({
                statusReasonCode: 'CAP_EXCEEDED',
                statusReasonFacts: [
                    {
                        figure: 'days',
                        capLevel: 'counterparty',
                        exceededBy: null,
                        contractNumber: null,
                    },
                ],
            })?.[0].key,
        ).toBe('partners.credit.change.stale.CAP_EXCEEDED.hidden');
        expect(
            partnerStaleParts({ statusReasonCode: 'MYSTERY', statusReasonFacts: [] }),
        ).toBeNull();
    });
});
