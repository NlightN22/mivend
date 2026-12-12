import { describe, expect, it } from 'vitest';
import { hasNoCreditFigures } from '../../api/partnerCreditView';

describe('hasNoCreditFigures', () => {
    it('is true only when both figures are empty', () => {
        expect(hasNoCreditFigures({ amount: null, termDays: null })).toBe(true);
        expect(hasNoCreditFigures({ amount: null, termDays: 14 })).toBe(false);
        expect(hasNoCreditFigures({ amount: '0.00', termDays: null })).toBe(false);
        expect(hasNoCreditFigures({ amount: '10.00', termDays: 0 })).toBe(false);
    });
});
