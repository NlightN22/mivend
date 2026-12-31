import { describe, expect, it } from 'vitest';

import { AllocationError } from '../../allocation-rules';
import {
    CycleWindowError,
    monthsBetween,
    sameMonthLastYear,
    spreadWindow,
    windowProgress,
} from '../../cycle-window-rules';

const q = monthsBetween('2027-01-01', '2027-03-01');

describe('monthsBetween', () => {
    it('lists whole months across a year end', () => {
        expect(monthsBetween('2026-11-01', '2027-02-01')).toEqual([
            '2026-11-01',
            '2026-12-01',
            '2027-01-01',
            '2027-02-01',
        ]);
    });
    it('refuses 13 months, a reversed range and a mid-month day', () => {
        for (const [a, b] of [
            ['2027-01-01', '2028-01-01'],
            ['2027-03-01', '2027-01-01'],
            ['2027-01-15', '2027-02-01'],
        ]) {
            expect(() => monthsBetween(a, b)).toThrow(CycleWindowError);
        }
        expect(monthsBetween('2027-01-01', '2027-12-01')).toHaveLength(12);
    });
});

describe('spreadWindow', () => {
    it('puts everything into the expected month', () => {
        const spread = spreadWindow({
            months: q,
            target: 900,
            method: 'expected',
            expectedMonth: '2027-02-01',
        });
        expect([...spread.values()]).toEqual([0, 900, 0]);
    });
    it('refuses an expected month outside the window', () => {
        expect(() =>
            spreadWindow({ months: q, target: 1, method: 'expected', expectedMonth: '2027-05-01' }),
        ).toThrow(CycleWindowError);
    });
    it('keeps the sum and is deterministic when even does not divide', () => {
        const run = (): number[] => [
            ...spreadWindow({
                months: q,
                target: 100,
                method: 'even',
                expectedMonth: null,
            }).values(),
        ];
        expect(run()).toEqual(run());
        expect(run().reduce((a, b) => a + b, 0)).toBe(100);
        expect(run()).toEqual([34, 33, 33]);
    });
    it('follows history and refuses an all-zero history', () => {
        const history = new Map([
            ['2027-01-01', 1],
            ['2027-02-01', 0],
            ['2027-03-01', 3],
        ]);
        const spread = spreadWindow({
            months: q,
            target: 400,
            method: 'history',
            expectedMonth: null,
            history,
        });
        expect([...spread.values()]).toEqual([100, 0, 300]);
        expect(() =>
            spreadWindow({
                months: q,
                target: 400,
                method: 'history',
                expectedMonth: null,
                history: new Map(),
            }),
        ).toThrow(AllocationError);
    });
    it('a zero target spreads to zeros', () => {
        const spread = spreadWindow({ months: q, target: 0, method: 'even', expectedMonth: null });
        expect([...spread.values()]).toEqual([0, 0, 0]);
    });
});

describe('windowProgress and sameMonthLastYear', () => {
    it('accumulates and stops the fact at an unknown month', () => {
        const rows = windowProgress([
            { month: 'a', plan: 0, fact: 0 },
            { month: 'b', plan: 900, fact: null },
            { month: 'c', plan: 0, fact: 5 },
        ]);
        expect(rows.map(r => r.cumulativePlan)).toEqual([0, 900, 900]);
        expect(rows.map(r => r.cumulativeFact)).toEqual([0, null, null]);
    });
    it('reads the same month a year earlier, leap year included', () => {
        expect(sameMonthLastYear('2028-02-01')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
        expect(sameMonthLastYear('2029-02-01').from).toBe('2028-02-01');
        expect(sameMonthLastYear('2029-02-01').to).toBe('2028-02-29');
    });
});
