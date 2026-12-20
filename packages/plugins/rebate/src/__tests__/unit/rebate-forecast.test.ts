import { describe, expect, it } from 'vitest';

import { forecastMinDays, amountToDate, forecastOf } from '../../rebate-forecast';

const SCALE = [
    { threshold: 100_000, ratePercent: 2 },
    { threshold: 500_000, ratePercent: 4 },
];
const PERIOD = { from: '2027-01-01', to: '2027-01-10' };

describe('forecastOf', () => {
    it('spreads the turnover so far over the whole period and applies the scale', () => {
        expect(forecastOf(SCALE, 300_000, PERIOD, '2027-01-05', null, 0, 'whole-turnover')).toEqual(
            {
                forecastTurnover: 600_000,
                forecastBonusAmount: 24_000,
            },
        );
    });

    it('is null before the period, without turnover and without a scale', () => {
        expect(forecastOf(SCALE, 100, PERIOD, '2026-12-31', null, 0, 'whole-turnover')).toBeNull();
        expect(forecastOf(SCALE, 0, PERIOD, '2027-01-05', null, 0, 'whole-turnover')).toBeNull();
        expect(forecastOf([], 100, PERIOD, '2027-01-05', null, 0, 'whole-turnover')).toBeNull();
    });

    it('waits for min(14 days, 10% of the period) before it shows a value', () => {
        const long = { from: '2027-01-01', to: '2027-12-31' };
        expect(forecastOf(SCALE, 60_000, long, '2027-01-01', null, 0, 'whole-turnover')).toBeNull();
        expect(forecastOf(SCALE, 60_000, long, '2027-01-13', null, 0, 'whole-turnover')).toBeNull();
        expect(
            forecastOf(SCALE, 60_000, long, '2027-01-14', null, 0, 'whole-turnover')
                ?.forecastTurnover,
        ).toBe(Math.round((60_000 * 365) / 14));
        const short = { from: '2027-01-01', to: '2027-01-20' };
        expect(
            forecastOf(SCALE, 60_000, short, '2027-01-01', null, 0, 'whole-turnover'),
        ).toBeNull();
        expect(
            forecastOf(SCALE, 60_000, short, '2027-01-02', null, 0, 'whole-turnover')
                ?.forecastTurnover,
        ).toBe(600_000);
        expect(forecastMinDays(20)).toBe(2);
        expect(forecastMinDays(1000)).toBe(14);
    });

    it('on the last day and after it forecasts the fact itself', () => {
        expect(
            forecastOf(SCALE, 600_000, PERIOD, '2027-01-10', null, 0, 'whole-turnover')
                ?.forecastTurnover,
        ).toBe(600_000);
        expect(
            forecastOf(SCALE, 600_000, PERIOD, '2027-02-01', null, 0, 'whole-turnover')
                ?.forecastTurnover,
        ).toBe(600_000);
    });

    it('never exceeds the top step rate or the limit, and nets off the settled amount', () => {
        expect(
            forecastOf(SCALE, 900_000, PERIOD, '2027-01-05', null, 0, 'whole-turnover')
                ?.forecastBonusAmount,
        ).toBe(72_000);
        expect(
            forecastOf(SCALE, 900_000, PERIOD, '2027-01-05', 10_000, 0, 'whole-turnover')
                ?.forecastBonusAmount,
        ).toBe(10_000);
        expect(
            forecastOf(SCALE, 300_000, PERIOD, '2027-01-05', null, 4_000, 'whole-turnover')
                ?.forecastBonusAmount,
        ).toBe(20_000);
    });
});

describe('amountToDate', () => {
    const scale = [
        { threshold: 100_000, ratePercent: 2 },
        { threshold: 500_000, ratePercent: 3.5 },
    ];
    const progress = { factBase: 600_000, ratePercent: 3.5 };

    it('pays every part at its own rate on a progressive scale, within the limit', () => {
        expect(amountToDate(scale, progress, null, 'progressive')).toBe(11_500);
        expect(amountToDate(scale, progress, 5_000, 'progressive')).toBe(5_000);
    });

    it('pays the whole turnover at the progress rate otherwise, nothing at a zero rate', () => {
        expect(amountToDate(scale, progress, null, 'whole-turnover')).toBe(21_000);
        expect(amountToDate(scale, { ...progress, ratePercent: 0 }, null, 'whole-turnover')).toBe(
            0,
        );
    });

    it('pays nothing on a progressive scale while the assortment condition is unmet', () => {
        expect(amountToDate(scale, { ...progress, ratePercent: 0 }, null, 'progressive')).toBe(0);
    });
});
