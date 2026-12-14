import { describe, expect, it } from 'vitest';

import { lowerOnlyCredit, sameCredit } from '../../partner-credit-recompute.rule';

describe('lowerOnlyCredit', () => {
    const stored = { amount: '100.00', termDays: 30 };

    it('takes a lower or empty figure', () => {
        expect(lowerOnlyCredit(stored, { amount: '40.00', termDays: null })).toEqual({
            amount: '40.00',
            termDays: null,
            keptHigher: false,
        });
    });

    it('never raises a figure and judges the two apart', () => {
        expect(lowerOnlyCredit(stored, { amount: '900.00', termDays: 10 })).toEqual({
            amount: '100.00',
            termDays: 10,
            keptHigher: true,
        });
    });

    it('keeps an empty figure empty: empty means no cap', () => {
        const empty = { amount: null, termDays: null };
        expect(lowerOnlyCredit(empty, { amount: '5.00', termDays: 5 })).toEqual({
            ...empty,
            keptHigher: true,
        });
        expect(sameCredit(empty, empty)).toBe(true);
    });
});
