import { describe, expect, it } from 'vitest';

import { canTransition, isEditable } from '../../rebate-agreement-state';
import {
    accrualDelta,
    amountAtGoal,
    amountFor,
    amountIfEnded,
    progressOf,
    rateFor,
    scaleAmount,
    validateScale,
} from '../../rebate-scale';

const scale = [
    { threshold: 100_000, ratePercent: 2 },
    { threshold: 500_000, ratePercent: 3.5 },
];

describe('rebate scale', () => {
    it('applies the highest reached rate to the whole turnover', () => {
        expect(rateFor(scale, 99_999)).toBe(0);
        expect(rateFor(scale, 100_000)).toBe(2);
        expect(rateFor(scale, 499_999)).toBe(2);
        expect(rateFor(scale, 500_000)).toBe(3.5);
    });

    it('rounds the amount down in minor units', () => {
        expect(amountFor(333, 2)).toBe(6);
        expect(amountFor(0, 2)).toBe(0);
        expect(amountFor(1_000_000_000_000, 3.5)).toBe(35_000_000_000);
    });

    it('revalues earlier accruals when a step is reached', () => {
        const first = accrualDelta(scale, 400_000, 0, null, 'whole-turnover');
        expect(first).toMatchObject({ ratePercent: 2, cumulative: 8_000, delta: 8_000 });
        const second = accrualDelta(scale, 600_000, first.cumulative, null, 'whole-turnover');
        expect(second).toMatchObject({ ratePercent: 3.5, cumulative: 21_000, delta: 13_000 });
    });

    it('books a negative delta when a return drops below a step', () => {
        const back = accrualDelta(scale, 450_000, 21_000, null, 'whole-turnover');
        expect(back.delta).toBe(9_000 - 21_000);
    });

    it('caps the cumulative amount by the limit', () => {
        expect(accrualDelta(scale, 600_000, 0, 10_000, 'whole-turnover')).toMatchObject({
            cumulative: 10_000,
            delta: 10_000,
        });
    });

    it('is idempotent for an unchanged fact', () => {
        const first = accrualDelta(scale, 600_000, 0, null, 'whole-turnover');
        expect(accrualDelta(scale, 600_000, first.cumulative, null, 'whole-turnover').delta).toBe(
            0,
        );
    });

    it('refuses broken scales', () => {
        expect(validateScale([])).toEqual(['EMPTY']);
        expect(
            validateScale([
                { threshold: 5, ratePercent: 1 },
                { threshold: 5, ratePercent: 2 },
            ]),
        ).toContain('NOT_ASCENDING');
        expect(validateScale([{ threshold: 1, ratePercent: 0 }])).toContain('RATE_OUT_OF_RANGE');
        expect(
            validateScale([
                { threshold: 1, ratePercent: 3 },
                { threshold: 2, ratePercent: 2 },
            ]),
        ).toContain('RATE_NOT_RISING');
        expect(validateScale(scale)).toEqual([]);
    });
});

describe('rebate progress', () => {
    it('shows the step reached, the next one and what is missing', () => {
        expect(progressOf(scale, 50_000, null)).toMatchObject({
            ratePercent: 0,
            currentStep: null,
            nextStep: 0,
            missingToNext: 50_000,
        });
        expect(progressOf(scale, 120_000, 240_000)).toMatchObject({
            ratePercent: 2,
            currentStep: 0,
            nextThreshold: 500_000,
            missingToNext: 380_000,
            goalPercent: 50,
        });
    });

    it('has no next step on the top step and caps the goal at 100', () => {
        expect(progressOf(scale, 900_000, 600_000)).toMatchObject({
            currentStep: 1,
            nextStep: null,
            missingToNext: null,
            goalPercent: 100,
        });
    });
});

describe('rebate agreement lifecycle', () => {
    it('allows only the documented transitions', () => {
        expect(canTransition('draft', 'checking')).toBe(true);
        expect(canTransition('draft', 'active')).toBe(false);
        expect(canTransition('approval', 'active')).toBe(true);
        expect(canTransition('ended', 'active')).toBe(false);
    });

    it('edits only a draft', () => {
        expect(isEditable('draft')).toBe(true);
        expect(isEditable('active')).toBe(false);
    });
});

describe('rebate amounts for the client view', () => {
    it('settles the whole turnover at its step minus what is settled, never below zero', () => {
        expect(amountIfEnded(scale, 99_999, null, 0, 'whole-turnover')).toBe(0);
        expect(amountIfEnded(scale, 100_000, null, 0, 'whole-turnover')).toBe(2_000);
        expect(amountIfEnded(scale, 500_000, null, 0, 'whole-turnover')).toBe(17_500);
        expect(amountIfEnded(scale, 500_000, null, 5_000, 'whole-turnover')).toBe(12_500);
        expect(amountIfEnded(scale, 100_000, null, 9_000, 'whole-turnover')).toBe(0);
    });

    it('caps by the limit before subtracting what is settled', () => {
        expect(amountIfEnded(scale, 500_000, 10_000, 4_000, 'whole-turnover')).toBe(6_000);
        expect(amountIfEnded(scale, 500_000, 10_000, 10_000, 'whole-turnover')).toBe(0);
    });

    it('gives the total at the goal figure, capped, or null without a goal or a step', () => {
        expect(amountAtGoal(scale, 1_000_000, null, 'whole-turnover')).toBe(35_000);
        expect(amountAtGoal(scale, 1_000_000, 20_000, 'whole-turnover')).toBe(20_000);
        expect(amountAtGoal(scale, 500_000, null, 'whole-turnover')).toBe(17_500);
        expect(amountAtGoal(scale, 99_999, null, 'whole-turnover')).toBeNull();
        expect(amountAtGoal(scale, null, null, 'whole-turnover')).toBeNull();
    });
});

describe('progressive scale', () => {
    const progressive = (turnover: number): number => scaleAmount(scale, turnover, 'progressive');

    it('pays each step only on its own part of the turnover', () => {
        expect(progressive(99_999)).toBe(0);
        expect(progressive(100_000)).toBe(0);
        expect(progressive(499_999)).toBe(7_999);
        expect(progressive(500_000)).toBe(8_000);
        expect(progressive(600_000)).toBe(11_500);
        expect(scaleAmount(scale, 600_000, 'whole-turnover')).toBe(21_000);
    });

    it('rounds down once on the total, not per step', () => {
        const thirds = [
            { threshold: 0, ratePercent: 2.5 },
            { threshold: 30, ratePercent: 2.5 },
        ];
        expect(scaleAmount(thirds, 60, 'progressive')).toBe(1);
    });

    it('books the difference, negative after a return, and keeps the limit', () => {
        const up = accrualDelta(scale, 600_000, 0, null, 'progressive');
        expect(up).toEqual({ ratePercent: 3.5, cumulative: 11_500, delta: 11_500 });
        const back = accrualDelta(scale, 300_000, up.cumulative, null, 'progressive');
        expect(back).toEqual({ ratePercent: 2, cumulative: 4_000, delta: -7_500 });
        expect(accrualDelta(scale, 600_000, 0, 9_000, 'progressive').cumulative).toBe(9_000);
    });

    it('shows the client the progressive amounts', () => {
        expect(amountIfEnded(scale, 600_000, null, 1_500, 'progressive')).toBe(10_000);
        expect(amountAtGoal(scale, 700_000, null, 'progressive')).toBe(15_000);
        expect(amountAtGoal(scale, 50_000, null, 'progressive')).toBeNull();
    });
});
