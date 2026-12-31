import { describe, expect, it } from 'vitest';
import {
    monthsBetween,
    spreadPreview,
    splitByWeights,
    windowProgress,
} from '../../utils/cycleWindowSpread';

const months = monthsBetween('2027-01-01', '2027-03-01')!;

describe('monthsBetween', () => {
    it('lists first days and refuses 13 months or a non first day', () => {
        expect(months).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);
        expect(monthsBetween('2027-01-01', '2028-01-01')).toBeNull();
        expect(monthsBetween('2027-01-15', '2027-02-01')).toBeNull();
        expect(monthsBetween('2027-02-01', '2027-01-01')).toBeNull();
    });
    it('crosses a year', () => {
        expect(monthsBetween('2026-12-01', '2027-01-01')).toEqual(['2026-12-01', '2027-01-01']);
    });
});

describe('spreadPreview', () => {
    it('even keeps the sum and gives the remainder to the earlier month on a tie', () => {
        const spread = spreadPreview(months, 100, 'even', null)!;
        expect([...spread.values()]).toEqual([34, 33, 33]);
        expect([...spread.values()].reduce((a, b) => a + b, 0)).toBe(100);
    });
    it('expected puts all into the expected month', () => {
        const spread = spreadPreview(months, 100, 'expected', '2027-02-01')!;
        expect([...spread.values()]).toEqual([0, 100, 0]);
    });
    it('expected outside the window, history and a bad target give no preview', () => {
        expect(spreadPreview(months, 100, 'expected', '2027-09-01')).toBeNull();
        expect(spreadPreview(months, 100, 'history', null)).toBeNull();
        expect(spreadPreview(months, -1, 'even', null)).toBeNull();
    });
    it('all zero weights give no basis', () => {
        expect(splitByWeights(10, [{ key: 'a', weight: 0 }])).toBeNull();
    });
});

describe('windowProgress', () => {
    it('stops the running fact at an unreadable month and never reads it as zero', () => {
        const rows = windowProgress([
            { month: 'a', plan: 10, fact: 5 },
            { month: 'b', plan: 10, fact: null },
            { month: 'c', plan: 10, fact: 7 },
        ]);
        expect(rows.map(r => r.cumulativePlan)).toEqual([10, 20, 30]);
        expect(rows.map(r => r.cumulativeFact)).toEqual([5, null, null]);
    });
});
