import { describe, expect, it } from 'vitest';

import { ladderIssues, MAX_LADDER_STEPS } from '../../templates/ladder-scale';

const step = (threshold: number, percent: number) => ({ threshold, percent });

describe('ladderIssues', () => {
    it('accepts rising steps, fractional kilograms included', () => {
        expect(ladderIssues({ metric: 'weight', steps: [step(0.5, 1), step(100, 2)] })).toEqual([]);
        expect(ladderIssues({ metric: 'amount', steps: [step(100000, 100)] })).toEqual([]);
    });

    it.each([
        ['an unknown metric', 'volume', [step(1, 1)], 'METRIC'],
        ['no steps', 'weight', [], 'STEP_COUNT'],
        [
            'too many steps',
            'weight',
            Array.from({ length: MAX_LADDER_STEPS + 1 }, (_, i) => step(i + 1, i + 1)),
            'STEP_COUNT',
        ],
        ['a zero threshold', 'weight', [step(0, 1)], 'THRESHOLD'],
        ['a threshold that does not rise', 'weight', [step(5, 1), step(5, 2)], 'THRESHOLD'],
        ['a fraction of a minor unit', 'amount', [step(10.5, 1)], 'THRESHOLD'],
        ['an amount beyond the catalog limit', 'amount', [step(2 ** 31, 1)], 'THRESHOLD'],
        ['a percent that does not rise', 'weight', [step(1, 2), step(2, 2)], 'PERCENT'],
        ['a fractional percent', 'weight', [step(1, 2.5)], 'PERCENT'],
        ['a percent above 100', 'weight', [step(1, 101)], 'PERCENT'],
    ])('refuses %s', (_name, metric, steps, issue) => {
        expect(ladderIssues({ metric, steps })).toEqual([issue]);
    });
});
