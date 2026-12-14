import { describe, expect, it } from 'vitest';

import {
    paybackGrowth,
    percentOf,
    previousPeriod,
    productScope,
} from '../../special-terms-economics';

const day = (value: string): Date => new Date(`${value}T00:00:00Z`);
const iso = (value: Date): string => value.toISOString().slice(0, 10);
const period = (from: string, to: string, now: string): string[] => {
    const result = previousPeriod(day(from), day(to), day(now));
    return [iso(result.from), iso(result.to)];
};

describe('the previous period of special terms', () => {
    it('has the length of the terms and ends where they start, the end excluded', () => {
        expect(period('2030-03-01', '2030-03-31', '2030-06-01')).toEqual([
            '2030-01-29',
            '2030-03-01',
        ]);
    });

    it('ends today when the terms start later, so no future day is counted', () => {
        expect(period('2030-07-01', '2030-07-10', '2030-06-15')).toEqual([
            '2030-06-05',
            '2030-06-15',
        ]);
    });
});

describe('the cost of the concession', () => {
    it('is the percent of the decimal string, rounded to two places without floats', () => {
        expect(percentOf('1000.00', 7)).toBe('70.00');
        expect(percentOf('0.50', 1)).toBe('0.01');
        expect(percentOf('90071992547409.93', 10)).toBe('9007199254740.99');
        expect(percentOf('-200', 5)).toBe('-10.00');
    });
});

describe('the product group the turnover is narrowed to', () => {
    it('is a manufacturer or a category; any other group counts all products and says so', () => {
        expect(productScope('manufacturer', 'm1')).toMatchObject({
            manufacturerId: 'm1',
            narrowed: true,
        });
        expect(productScope('category', 'c1')).toMatchObject({
            productCategoryId: 'c1',
            narrowed: true,
        });
        expect(productScope('colour', 'red')).toEqual({
            manufacturerId: null,
            productCategoryId: null,
            narrowed: false,
        });
        expect(productScope(null, null).narrowed).toBe(true);
    });
});

describe('the volume growth that pays the concession back', () => {
    it('keeps the gross profit after the discount, rounded up to one decimal', () => {
        // margin 20%, discount 2%: 2 / 18 = 11.11%
        expect(paybackGrowth('100.00', '20.00', 2)).toEqual({
            state: 'ok',
            growthPercent: '11.2',
        });
        expect(paybackGrowth('100.00', '20.00', 10)).toEqual({
            state: 'ok',
            growthPercent: '100.0',
        });
    });

    it('is not payable when the margin is not above the discount, unavailable without revenue', () => {
        expect(paybackGrowth('100.00', '5.00', 5)).toEqual({ state: 'not_payable' });
        expect(paybackGrowth('100.00', '-3.00', 1)).toEqual({ state: 'not_payable' });
        expect(paybackGrowth('0.00', '0.00', 1)).toEqual({ state: 'unavailable' });
        expect(paybackGrowth('-10.00', '-2.00', 1)).toEqual({ state: 'unavailable' });
    });
});
