import { describe, expect, it } from 'vitest';

import {
    AllocationError,
    computeAllocation,
    reconciliationBreaks,
    sameDaysLastYear,
    splitByWeights,
} from '../../allocation-rules';

const sum = (m: Map<string, number>): number => [...m.values()].reduce((a, v) => a + v, 0);

describe('splitByWeights', () => {
    it('keeps the sum and gives the extra unit to the biggest fraction', () => {
        const result = splitByWeights(100, [
            { key: 'a', weight: 1 },
            { key: 'b', weight: 1 },
            { key: 'c', weight: 1 },
        ]);
        expect(sum(result)).toBe(100);
        expect([...result.values()].sort()).toEqual([33, 33, 34]);
        expect(result.get('a')).toBe(34);
    });

    it('is deterministic whatever the input order', () => {
        const a = splitByWeights(10, [
            { key: 'x', weight: 1 },
            { key: 'y', weight: 1 },
            { key: 'z', weight: 1 },
        ]);
        const b = splitByWeights(10, [
            { key: 'z', weight: 1 },
            { key: 'y', weight: 1 },
            { key: 'x', weight: 1 },
        ]);
        expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
    });

    it('gives a zero weight nothing and refuses when every weight is zero', () => {
        const result = splitByWeights(7, [
            { key: 'a', weight: 0 },
            { key: 'b', weight: 5 },
        ]);
        expect(result.get('a')).toBe(0);
        expect(result.get('b')).toBe(7);
        expect(() => splitByWeights(7, [{ key: 'a', weight: 0 }])).toThrow(AllocationError);
    });

    it('does not lose precision on large amounts', () => {
        const result = splitByWeights(9_000_000_000_000_000, [
            { key: 'a', weight: 3_000_000_000_000 },
            { key: 'b', weight: 1 },
        ]);
        expect(sum(result)).toBe(9_000_000_000_000_000);
    });

    it('refuses a negative weight', () => {
        expect(() => splitByWeights(1, [{ key: 'a', weight: -1 }])).toThrow(AllocationError);
    });
});

describe('computeAllocation', () => {
    const figures = new Map([
        ['a', 60],
        ['b', 40],
    ]);

    it('splits what is left after the reserve and reconciles', () => {
        const r = computeAllocation({
            method: 'history',
            amount: 1000,
            reserve: 100,
            children: ['a', 'b'],
            figures,
        });
        expect(r.amounts.get('a')).toBe(540);
        expect(r.amounts.get('b')).toBe(360);
        expect(r.remainder).toBe(0);
    });

    it('even ignores the figures', () => {
        const r = computeAllocation({
            method: 'even',
            amount: 101,
            reserve: 0,
            children: ['a', 'b'],
            figures,
        });
        expect(sum(r.amounts)).toBe(101);
    });

    it('manual leaves the difference as a remainder and refuses an excess', () => {
        const ok = computeAllocation({
            method: 'manual',
            amount: 100,
            reserve: 10,
            children: ['a', 'b'],
            figures: new Map([['a', 30]]),
        });
        expect(ok.remainder).toBe(60);
        expect(() =>
            computeAllocation({
                method: 'manual',
                amount: 100,
                reserve: 10,
                children: ['a'],
                figures: new Map([['a', 95]]),
            }),
        ).toThrow(AllocationError);
    });

    it('refuses a reserve above the amount and an empty child list', () => {
        expect(() =>
            computeAllocation({ method: 'even', amount: 5, reserve: 6, children: ['a'], figures }),
        ).toThrow(AllocationError);
        expect(() =>
            computeAllocation({ method: 'even', amount: 5, reserve: 0, children: [], figures }),
        ).toThrow(AllocationError);
    });
});

describe('reconciliationBreaks', () => {
    const lines = [
        { id: 1, parentLineId: null, amount: 100, metric: 'turnover' },
        { id: 2, parentLineId: 1, amount: 60, metric: 'turnover' },
        { id: 3, parentLineId: 1, amount: 30, metric: 'turnover' },
    ];
    const scope = new Set([1, 2, 3]);
    const additive = new Set(['turnover']);

    it('blocks an undistributed remainder and passes a reserve that closes it', () => {
        expect(reconciliationBreaks(lines, scope, new Map(), additive, true)).toEqual([
            { lineId: 1, remainder: 10, reason: 'UNRECONCILED' },
        ]);
        expect(reconciliationBreaks(lines, scope, new Map([[1, 10]]), additive, true)).toEqual([]);
    });

    it('blocks over distribution and a reserve the model does not allow', () => {
        const over = [{ ...lines[0], amount: 80 }, lines[1], lines[2]];
        expect(reconciliationBreaks(over, scope, new Map(), additive, true)[0].remainder).toBe(-10);
        expect(reconciliationBreaks(lines, scope, new Map([[1, 10]]), additive, false)).toEqual([
            { lineId: 1, remainder: 10, reason: 'RESERVE_NOT_ALLOWED' },
        ]);
    });

    it('skips lines outside the part, without children, or of a non-additive measure', () => {
        expect(reconciliationBreaks(lines, new Set([2, 3]), new Map(), additive, true)).toEqual([]);
        expect(reconciliationBreaks(lines, scope, new Map(), new Set(), true)).toEqual([]);
    });
});

describe('sameDaysLastYear', () => {
    it('shifts a day back one year and clamps 29 February', () => {
        expect(sameDaysLastYear('2027-03-31')).toBe('2026-03-31');
        expect(sameDaysLastYear('2028-02-29')).toBe('2027-02-28');
    });
});
