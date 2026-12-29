import { describe, expect, it } from 'vitest';

import {
    contractTermGaps,
    hasNoDistribution,
    type TermGapContract,
    type TermGapCounterparty,
    type TermGapPartner,
} from '../../partner-credit-term-gap-rules';

const contract = (over: Partial<TermGapContract> = {}): TermGapContract => ({
    isActive: true,
    creditType: true,
    finished: false,
    isMain: false,
    debtDaysLimit: 10,
    carriesLimit: true,
    ...over,
});
const counterparty = (contracts: TermGapContract[], days = 10): TermGapCounterparty => ({
    paymentDelayDays: days,
    contracts,
});
const partner = (over: Partial<TermGapPartner> = {}): TermGapPartner => ({
    creditLimitAmount: 1000,
    creditTermDays: 30,
    counterparties: [],
    ...over,
});
const gaps = (p: TermGapPartner, c: TermGapCounterparty, k: TermGapContract): string[] =>
    contractTermGaps(p, c, k);

describe('contractTermGaps', () => {
    it('is empty for a consistent contract', () => {
        const k = contract({ isMain: true });
        expect(gaps(partner(), counterparty([k]), k)).toEqual([]);
    });

    it('finds empty days for null and zero, not for a positive value', () => {
        for (const days of [null, 0]) {
            const k = contract({ debtDaysLimit: days });
            expect(gaps(partner(), counterparty([k]), k)).toEqual(['days-empty']);
        }
    });

    it('finds a main contract above the counterparty term, and only the main one', () => {
        const main = contract({ isMain: true, debtDaysLimit: 20 });
        expect(gaps(partner(), counterparty([main], 10), main)).toEqual(['main-over-counterparty']);
        const other = contract({ debtDaysLimit: 20 });
        expect(gaps(partner(), counterparty([other], 10), other)).toEqual([]);
        expect(gaps(partner(), counterparty([main], 20), main)).toEqual([]);
    });

    it('finds days above the partner term, and none when the partner has no term', () => {
        const k = contract({ debtDaysLimit: 40 });
        expect(gaps(partner(), counterparty([k], 40), k)).toEqual(['days-over-partner']);
        expect(gaps(partner({ creditTermDays: null }), counterparty([k], 40), k)).toEqual([]);
        expect(gaps(partner({ creditTermDays: 40 }), counterparty([k], 40), k)).toEqual([]);
    });

    it('reports several gaps of one contract', () => {
        const k = contract({ isMain: true, debtDaysLimit: 40 });
        expect(gaps(partner(), counterparty([k], 10), k)).toEqual([
            'main-over-counterparty',
            'days-over-partner',
        ]);
    });

    it('ignores a partner without a positive limit', () => {
        const k = contract({ debtDaysLimit: null });
        for (const creditLimitAmount of [0, null]) {
            expect(gaps(partner({ creditLimitAmount }), counterparty([k]), k)).toEqual([]);
        }
    });

    it('ignores inactive, finished and non-credit contracts', () => {
        for (const over of [{ isActive: false }, { finished: true }, { creditType: false }]) {
            const k = contract({ debtDaysLimit: null, ...over });
            expect(gaps(partner(), counterparty([k]), k)).toEqual([]);
        }
    });
});

describe('hasNoDistribution', () => {
    it('is true when no contract carries a limit or days', () => {
        const k = contract({ debtDaysLimit: null, carriesLimit: false });
        expect(hasNoDistribution(partner({ counterparties: [counterparty([k])] }))).toBe(true);
        expect(hasNoDistribution(partner())).toBe(true);
    });

    it('is false when one contract carries a limit or days', () => {
        const limit = contract({ debtDaysLimit: null });
        const days = contract({ carriesLimit: false });
        expect(hasNoDistribution(partner({ counterparties: [counterparty([limit])] }))).toBe(false);
        expect(hasNoDistribution(partner({ counterparties: [counterparty([days])] }))).toBe(false);
    });

    it('does not count inactive, finished or non-credit contracts', () => {
        for (const over of [{ isActive: false }, { finished: true }, { creditType: false }]) {
            const k = contract(over);
            expect(hasNoDistribution(partner({ counterparties: [counterparty([k])] }))).toBe(true);
        }
    });

    it('is false for a partner without a positive limit', () => {
        expect(hasNoDistribution(partner({ creditLimitAmount: 0 }))).toBe(false);
        expect(hasNoDistribution(partner({ creditLimitAmount: null }))).toBe(false);
    });
});
