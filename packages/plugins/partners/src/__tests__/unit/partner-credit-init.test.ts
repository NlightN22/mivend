import { describe, expect, it } from 'vitest';

import { initialPartnerCredit, type InitContract } from '../../partner-credit-init';

const contract = (over: Partial<InitContract> = {}): InitContract => ({
    creditLimit: '100',
    debtDaysLimit: null,
    isActive: true,
    controlledIndividually: false,
    isMain: false,
    ...over,
});

describe('initialPartnerCredit', () => {
    it('sums limits in minor units without float errors', () => {
        const result = initialPartnerCredit([
            contract({ creditLimit: '0.10' }),
            contract({ creditLimit: '0.20' }),
            contract({ creditLimit: '1000000.07' }),
        ]);
        expect(result.amount).toBe('1000000.37');
    });

    it('rounds a third decimal half up and keeps integers whole', () => {
        expect(initialPartnerCredit([contract({ creditLimit: '1.005' })]).amount).toBe('1.01');
        expect(initialPartnerCredit([contract({ creditLimit: '1.004' })]).amount).toBe('1.00');
        expect(initialPartnerCredit([contract({ creditLimit: '250' })]).amount).toBe('250.00');
    });

    it('ignores non-numeric, empty, inactive and individually controlled limits', () => {
        const result = initialPartnerCredit([
            contract({ creditLimit: 'abc' }),
            contract({ creditLimit: '-5' }),
            contract({ creditLimit: null }),
            contract({ creditLimit: '900', isActive: false }),
            contract({ creditLimit: '800', controlledIndividually: true }),
            contract({ creditLimit: '70', controlledIndividually: null }),
        ]);
        expect(result.amount).toBe('70.00');
    });

    it('leaves the limit null when nothing numeric or positive is computable', () => {
        expect(initialPartnerCredit([]).amount).toBeNull();
        expect(initialPartnerCredit([contract({ creditLimit: null })]).amount).toBeNull();
        expect(initialPartnerCredit([contract({ creditLimit: '0' })]).amount).toBeNull();
    });

    it('takes the largest term of the active main contracts only', () => {
        const result = initialPartnerCredit([
            contract({ isMain: true, debtDaysLimit: 14 }),
            contract({ isMain: true, debtDaysLimit: 30 }),
            contract({ isMain: false, debtDaysLimit: 90 }),
            contract({ isMain: true, debtDaysLimit: 60, isActive: false }),
        ]);
        expect(result.termDays).toBe(30);
    });

    it('keeps an explicit zero term, leaves null without a main term, and sets the figures independently', () => {
        expect(initialPartnerCredit([contract({ isMain: true, debtDaysLimit: 0 })]).termDays).toBe(
            0,
        );
        const noTerm = initialPartnerCredit([contract({ creditLimit: '10' })]);
        expect(noTerm).toEqual({ amount: '10.00', termDays: null });
        const noLimit = initialPartnerCredit([
            contract({ creditLimit: null, isMain: true, debtDaysLimit: 7 }),
        ]);
        expect(noLimit).toEqual({ amount: null, termDays: 7 });
    });

    it('counts a main contract controlled individually for the term but not for the limit', () => {
        const result = initialPartnerCredit([
            contract({
                creditLimit: '500',
                controlledIndividually: true,
                isMain: true,
                debtDaysLimit: 21,
            }),
        ]);
        expect(result).toEqual({ amount: null, termDays: 21 });
    });

    it('writes a term of 180 and below, never above the ceiling', () => {
        const term = (days: number): number | null =>
            initialPartnerCredit([contract({ isMain: true, debtDaysLimit: days })]).termDays;
        expect(term(180)).toBe(180);
        expect(term(181)).toBeNull();
        expect(term(3000)).toBeNull();
        expect(term(9999)).toBeNull();
    });

    it('leaves the term null when any counterparty main term is above the ceiling, the limit is still written', () => {
        const result = initialPartnerCredit([
            contract({ isMain: true, debtDaysLimit: 3000 }),
            contract({ isMain: true, debtDaysLimit: 14 }),
        ]);
        expect(result).toEqual({ amount: '200.00', termDays: null });
    });

    it('sets the limit alone for a partner without a term', () => {
        expect(initialPartnerCredit([contract({ creditLimit: '30' })])).toEqual({
            amount: '30.00',
            termDays: null,
        });
    });
});
