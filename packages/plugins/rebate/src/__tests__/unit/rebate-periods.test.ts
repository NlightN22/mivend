import { describe, expect, it } from 'vitest';

import { dueSettlementPeriods, settlementPeriodEnd } from '../../rebate-periods';

describe('dueSettlementPeriods', () => {
    it('lists quarters that have ended and not the running one', () => {
        expect(dueSettlementPeriods('2027-01-01', '2027-12-31', 'quarter', '2027-07-05')).toEqual([
            { from: '2027-01-01', to: '2027-03-31' },
            { from: '2027-04-01', to: '2027-06-30' },
        ]);
    });

    it('is empty before the first period ends', () => {
        expect(dueSettlementPeriods('2027-01-01', '2027-12-31', 'month', '2027-01-31')).toEqual([]);
    });

    it('cuts the last period at the end of the agreement', () => {
        expect(dueSettlementPeriods('2027-01-01', '2027-02-14', 'month', '2027-03-01')).toEqual([
            { from: '2027-01-01', to: '2027-01-31' },
            { from: '2027-02-01', to: '2027-02-14' },
        ]);
    });

    it('settles once at the end when the interval is the whole term', () => {
        expect(dueSettlementPeriods('2027-01-01', '2027-12-31', 'end', '2027-12-31')).toEqual([]);
        expect(dueSettlementPeriods('2027-01-01', '2027-12-31', 'end', '2028-01-01')).toEqual([
            { from: '2027-01-01', to: '2027-12-31' },
        ]);
    });

    it('keeps the start day of an agreement that begins mid-month', () => {
        expect(dueSettlementPeriods('2027-01-16', '2027-12-31', 'month', '2027-03-01')).toEqual([
            { from: '2027-01-16', to: '2027-02-15' },
        ]);
    });
});

describe('settlementPeriodEnd', () => {
    const end = (day: string, interval: 'quarter' | 'end' = 'quarter'): string =>
        settlementPeriodEnd('2027-01-01', '2027-11-15', interval, day);

    it('gives the end of the running period, its last day included', () => {
        expect(end('2027-03-31')).toBe('2027-03-31');
        expect(end('2027-04-01')).toBe('2027-06-30');
    });

    it('gives the first end before the start and the program end in the cut last period and after it', () => {
        expect(end('2026-12-01')).toBe('2027-03-31');
        expect(end('2027-10-01')).toBe('2027-11-15');
        expect(end('2028-01-01')).toBe('2027-11-15');
    });

    it('gives the program end for a single settlement', () => {
        expect(end('2027-02-01', 'end')).toBe('2027-11-15');
    });
});
