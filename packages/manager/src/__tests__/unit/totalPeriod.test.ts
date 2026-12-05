import { describe, expect, it } from 'vitest';
import { periodRange, periodValueOf, periodValues } from '../../utils/totalPeriod';

describe('total period', () => {
    it('turns a month, a quarter and a year into first and last days', () => {
        expect(periodRange('month', '2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
        expect(periodRange('quarter', '2027-Q4')).toEqual({ from: '2027-10-01', to: '2027-12-31' });
        expect(periodRange('year', '2027')).toEqual({ from: '2027-01-01', to: '2027-12-31' });
    });

    it('offers three years around today, the newest first', () => {
        const today = new Date(2027, 4, 10);
        expect(periodValueOf('quarter', today)).toBe('2027-Q2');
        expect(periodValues('month', today)).toHaveLength(36);
        expect(periodValues('month', today)[0]).toBe('2028-12');
    });
});
