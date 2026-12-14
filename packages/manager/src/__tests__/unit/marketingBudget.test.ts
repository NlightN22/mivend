import { describe, expect, it } from 'vitest';
import { parseBudgetMinor } from '../../utils/marketingBudget';

describe('parseBudgetMinor', () => {
    it('turns major units into minor units, comma or dot', () => {
        expect(parseBudgetMinor('1250')).toBe(125000);
        expect(parseBudgetMinor(' 12,5 ')).toBe(1250);
        expect(parseBudgetMinor('0.07')).toBe(7);
        expect(parseBudgetMinor('0')).toBe(0);
    });

    it('treats empty as no budget', () => {
        expect(parseBudgetMinor('')).toBeNull();
        expect(parseBudgetMinor('  ')).toBeNull();
    });

    it.each(['-1', '1.234', 'abc', '1e5', '12 000', '99999999999999'])('refuses %s', raw => {
        expect(parseBudgetMinor(raw)).toBe('invalid');
    });
});
