import { describe, expect, it } from 'vitest';

import { periodEnded, planAttainment } from '../../utils/salesPlanAttainment';

describe('planAttainment', () => {
    it('gives the percent while the period runs and no verdict', () => {
        expect(planAttainment(3000000, 1232300, false)).toEqual({ percent: 41, verdict: null });
    });

    it('reads the verdict from fact against plan after the end', () => {
        expect(planAttainment(1000000, 1232300, true)).toEqual({
            percent: 123,
            verdict: 'fulfilled',
        });
        expect(planAttainment(3000000, 1232300, true)).toEqual({
            percent: 41,
            verdict: 'notFulfilled',
        });
        expect(planAttainment(100, 100, true)?.verdict).toBe('fulfilled');
    });

    it('says nothing without a fact or a plan to compare', () => {
        expect(planAttainment(100, null, true)).toBeNull();
        expect(planAttainment(0, 50, true)).toBeNull();
    });
});

describe('periodEnded', () => {
    it('counts the end day as part of the period', () => {
        expect(periodEnded('2026-12-31T00:00:00.000Z', new Date(2026, 11, 31, 23, 0))).toBe(false);
        expect(periodEnded('2026-12-31T00:00:00.000Z', new Date(2027, 0, 1, 0, 5))).toBe(true);
    });
});
