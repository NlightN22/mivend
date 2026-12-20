import { describe, expect, it } from 'vitest';

import { cutAmount } from '../../rebate-basis';

describe('proportional budget cut', () => {
    it('pays in full while everyone earned less than the budget', () => {
        expect(cutAmount(300, 1000, { accrued: 500, settled: 0 })).toBe(300);
    });

    it('shares the budget in proportion to what each earned', () => {
        expect(cutAmount(600, 1000, { accrued: 1400, settled: 0 })).toBe(300);
        expect(cutAmount(1400, 1000, { accrued: 600, settled: 0 })).toBe(700);
    });

    it('never pays more than what the others left of the budget', () => {
        expect(cutAmount(600, 1000, { accrued: 1400, settled: 850 })).toBe(150);
        expect(cutAmount(600, 1000, { accrued: 0, settled: 1200 })).toBe(0);
    });
});
