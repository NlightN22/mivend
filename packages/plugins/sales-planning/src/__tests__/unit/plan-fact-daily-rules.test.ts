import { describe, expect, it } from 'vitest';

import type { ManagerPerformanceRow } from '../../manager-card/manager-performance-rules';
import {
    cumulativeByDay,
    monthlyTurnoverLines,
    stateOfMissingFact,
} from '../../plan-fact-daily/plan-fact-daily-rules';

const row = (over: Partial<ManagerPerformanceRow>): ManagerPerformanceRow => ({
    versionId: 1,
    factSource: 'turnover',
    lineId: '1',
    planNumber: '100',
    metric: 'turnover',
    name: 'Turnover',
    unit: 'money',
    brands: [],
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    plan: 1000,
    fact: 0,
    unavailableReason: null,
    ...over,
});

describe('cumulativeByDay', () => {
    it('carries the total over days without sales and stops at the as-of day', () => {
        const points = cumulativeByDay(
            '2027-01',
            '2027-01-04',
            new Map([
                ['2027-01-01', 100],
                ['2027-01-03', 50],
            ]),
        );
        expect(points).toEqual([
            { day: '2027-01-01', cumulative: 100 },
            { day: '2027-01-02', cumulative: 100 },
            { day: '2027-01-03', cumulative: 150 },
            { day: '2027-01-04', cumulative: 150 },
        ]);
    });

    it('is cut at the end of a past month and counts returns as negative days', () => {
        const points = cumulativeByDay(
            '2027-02',
            '2027-05-10',
            new Map([
                ['2027-02-28', -30],
                ['2027-02-27', 80],
            ]),
        );
        expect(points).toHaveLength(28);
        expect(points[27]).toEqual({ day: '2027-02-28', cumulative: 50 });
    });
});

describe('monthlyTurnoverLines', () => {
    it('keeps money turnover lines of plans inside the month only', () => {
        const kept = monthlyTurnoverLines(
            [
                row({ lineId: 'a' }),
                row({ lineId: 'gross', factSource: 'gross-profit' }),
                row({ lineId: 'kg', unit: 'weight_kg' }),
                row({ lineId: 'quarter', periodEnd: '2027-03-31' }),
            ],
            '2027-01',
        );
        expect(kept.map(r => r.lineId)).toEqual(['a']);
    });
});

describe('stateOfMissingFact', () => {
    it.each([
        ['customers hidden', 'HIDDEN'],
        ['no analytics right', 'FORBIDDEN'],
        ['unsupported filter', 'UNSUPPORTED'],
        ['analytics unavailable', 'UNAVAILABLE'],
        [null, 'UNAVAILABLE'],
    ])('%s is %s', (reason, state) => {
        expect(stateOfMissingFact(reason)).toBe(state);
    });
});
