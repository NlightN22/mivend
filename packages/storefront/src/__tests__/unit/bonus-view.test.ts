import { describe, expect, it } from 'vitest';
import { formatDay, formatRate, ladderOf } from '../../pages/bonuses/bonusView';

const SCALE = [
    { threshold: 100000, ratePercent: 1 },
    { threshold: 500000, ratePercent: 2.5 },
    { threshold: 900000, ratePercent: 4 },
];
const states = (position: Parameters<typeof ladderOf>[1]): string[] =>
    ladderOf(SCALE, position).map(s => s.state);

describe('ladderOf', () => {
    it('marks the step reached, the ones behind it and the next one', () => {
        expect(states({ currentStep: 1, nextStep: 2 })).toEqual(['passed', 'current', 'next']);
    });

    it('has no current step below the first threshold, and the first step is next', () => {
        expect(states({ currentStep: null, nextStep: 0 })).toEqual(['next', 'ahead', 'ahead']);
    });

    it('has no next step on the top step', () => {
        expect(states({ currentStep: 2, nextStep: null })).toEqual(['passed', 'passed', 'current']);
    });

    it('marks every step unknown when the progress is unknown, never as reached', () => {
        expect(states(null)).toEqual(['unknown', 'unknown', 'unknown']);
    });

    it('keeps the agreed thresholds and rates as they are', () => {
        expect(ladderOf(SCALE, null).map(s => [s.threshold, s.ratePercent])).toEqual(
            SCALE.map(s => [s.threshold, s.ratePercent]),
        );
    });
});

describe('formatters', () => {
    it('shows a rate with at most two decimals', () => {
        expect(formatRate(2.5)).toMatch(/^2[.,]5\s?%$/);
        expect(formatRate(4)).toMatch(/^4\s?%$/);
    });

    it('does not shift a calendar day across time zones', () => {
        expect(formatDay('2027-01-01')).toContain('1');
        expect(formatDay('2027-01-01')).toContain('2027');
    });
});
