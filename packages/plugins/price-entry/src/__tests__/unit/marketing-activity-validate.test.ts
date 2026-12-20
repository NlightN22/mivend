import { describe, expect, it } from 'vitest';

import {
    MAX_GOAL_LENGTH,
    validateBudget,
    validateGoal,
    validateTargetSales,
    validateTitle,
} from '../../marketing-activity-validate';

describe('validateGoal', () => {
    it('trims and keeps a short goal, an empty or missing one is null', () => {
        expect(validateGoal('  sales growth ')).toBe('sales growth');
        expect(validateGoal('   ')).toBeNull();
        expect(validateGoal(undefined)).toBeNull();
        expect(validateGoal(null)).toBeNull();
    });

    it('accepts the maximum length and refuses one more', () => {
        expect(validateGoal('a'.repeat(MAX_GOAL_LENGTH))).toHaveLength(MAX_GOAL_LENGTH);
        expect(() => validateGoal('a'.repeat(MAX_GOAL_LENGTH + 1))).toThrow(/goal/);
    });
});

describe('validateBudget', () => {
    it('accepts null, zero and a whole amount', () => {
        expect(validateBudget(null)).toBeNull();
        expect(validateBudget(undefined)).toBeNull();
        expect(validateBudget(0)).toBe(0);
        expect(validateBudget(50_000_000_00)).toBe(50_000_000_00);
    });

    it.each([-1, 1.5, Number.NaN, Infinity, 2 ** 53])('refuses %s', value => {
        expect(() => validateBudget(value)).toThrow(/budget/);
    });
});

describe('validateTargetSales', () => {
    it('is a whole non-negative amount in minor units, or none', () => {
        expect(validateTargetSales(undefined)).toBeNull();
        expect(validateTargetSales(null)).toBeNull();
        expect(validateTargetSales(250_050)).toBe(250_050);
        expect(() => validateTargetSales(-1)).toThrow(/sales target/);
        expect(() => validateTargetSales(1.5)).toThrow(/sales target/);
    });
});

describe('validateTitle', () => {
    it('requires a title within the limit', () => {
        expect(validateTitle(' Spring ')).toBe('Spring');
        expect(() => validateTitle('  ')).toThrow();
        expect(() => validateTitle('a'.repeat(201))).toThrow();
    });
});
