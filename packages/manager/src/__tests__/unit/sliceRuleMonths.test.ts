import { describe, expect, it } from 'vitest';

import { lastMonthOfRule, ruleEndAfterMonth } from '../../utils/salesMonths';

describe('product rule months', () => {
    it('stores the day after the last month and reads the month back, across a year end', () => {
        expect(ruleEndAfterMonth('2026-12')).toBe('2027-01-01');
        expect(lastMonthOfRule('2027-01-01')).toBe('2026-12');
        expect(ruleEndAfterMonth('2027-02')).toBe('2027-03-01');
        expect(lastMonthOfRule('2027-03-01')).toBe('2027-02');
    });
});
