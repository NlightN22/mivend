import { describe, expect, it } from 'vitest';

import { countedDay, monthOfBucket, packRuns, runsOf, thresholdText } from '../../count-fact-plan';

const ids = (n: number, prefix = 'u'): string[] =>
    Array.from({ length: n }, (_, i) => `${prefix}${i}`);

describe('count fact planning', () => {
    it('counts a finished month on its last day and a running one today', () => {
        expect(countedDay('2026-11', '2026-12-06')).toBe('2026-11-30');
        expect(countedDay('2026-12', '2026-12-06')).toBe('2026-12-06');
    });

    it('shares the sets between months with the same partners and counterparties and skips empty months', () => {
        const set = (partner: string, ...ids: string[]) => ({ partner, ids });
        const runs = runsOf(
            new Map([
                ['2026-10', [set('p', 'a', 'b')]],
                ['2026-11', [set('p', 'a')]],
                ['2026-12', [set('p', 'a', 'b'), set('q')]],
                ['2027-01', []],
                ['2027-02', [set('q')]],
            ]),
        );
        expect(runs.map(r => [r.setId, r.months])).toEqual([
            ['r0', ['2026-10', '2026-12']],
            ['r1', ['2026-11']],
        ]);
        expect(runs[0].members).toEqual(['a', 'b']);
    });

    it('packs the sets into calls under one budget of 50,000 ids and refuses a set above it', () => {
        const run = (setId: string, n: number) => ({
            setId,
            sets: [],
            members: ids(n, setId),
            months: ['m'],
        });
        const { calls, tooLarge } = packRuns([
            run('a', 30_000),
            run('b', 20_000),
            run('c', 1),
            run('d', 50_001),
        ]);
        expect(calls.map(c => c.map(r => r.setId))).toEqual([['a', 'b'], ['c']]);
        expect(tooLarge.map(r => r.setId)).toEqual(['d']);
    });

    it('reads a bucket as the same month whether it starts at a local or a UTC midnight', () => {
        expect(monthOfBucket(new Date('2026-11-30T21:00:00Z'))).toBe('2026-12');
        expect(monthOfBucket(new Date('2026-12-01T00:00:00Z'))).toBe('2026-12');
    });

    it('writes the threshold as a decimal of major units, empty for any positive net shipment', () => {
        expect(thresholdText(null)).toBe('');
        expect(thresholdText(150_005)).toBe('1500.05');
        expect(thresholdText(50)).toBe('0.50');
    });
});
