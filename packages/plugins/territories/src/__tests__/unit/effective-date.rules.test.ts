import { describe, expect, it } from 'vitest';

import {
    addDay,
    firstDayOfNextMonth,
    nextBoundary,
    rolledForward,
} from '../../effective-date.rules';
import { PlanPeriodPort } from '../../plan-period.port';

describe('the next plan period', () => {
    it('is the first day of next month without an approved plan, across a year end', () => {
        expect(nextBoundary('2026-03-01', null)).toBe('2026-04-01');
        expect(nextBoundary('2026-01-31', null)).toBe('2026-02-01');
        expect(nextBoundary('2026-12-31', null)).toBe('2027-01-01');
        expect(firstDayOfNextMonth('2026-11-15')).toBe('2026-12-01');
    });

    it('is the day after the approved running period, at a month, year and leap end', () => {
        expect(nextBoundary('2026-02-10', '2026-03-31')).toBe('2026-04-01');
        expect(nextBoundary('2026-02-10', '2026-12-31')).toBe('2027-01-01');
        expect(nextBoundary('2026-02-10', '2026-02-14')).toBe('2026-02-15');
        expect(addDay('2028-02-28')).toBe('2028-02-29');
        // A period ending today leaves tomorrow.
        expect(nextBoundary('2026-02-10', '2026-02-10')).toBe('2026-02-11');
    });

    it('keeps a planned day that is still ahead and rolls a late decision to the boundary', () => {
        expect(rolledForward('2026-05-01', '2026-04-01')).toBe('2026-05-01');
        // Approved on or after the planned day: never that day or today.
        expect(rolledForward('2026-04-01', nextBoundary('2026-04-01', null))).toBe('2026-05-01');
        expect(rolledForward('2026-04-01', '2026-07-01')).toBe('2026-07-01');
    });

    it('refuses to date anything while sales planning is not connected', () => {
        expect(() =>
            new PlanPeriodPort().latestApprovedEnd({} as never, [1], '2026-01-01'),
        ).toThrow(/not connected/);
    });
});
