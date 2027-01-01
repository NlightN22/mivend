import { describe, expect, it } from 'vitest';
import { buildDynamicsChart, yearsLabel } from '../../api/salesDynamicsSeries';
import { businessMonth, dynamicsWindow } from '../../api/salesDynamics';
import { formatAxisTick } from '../../i18n/formatAxis';

const month = (i: number): string => new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10);
const months = (n: number): string[] => Array.from({ length: n }, (_, i) => month(i));
const total = (values: number[]): Array<{ key: string; label: string; values: string[] }> => [
    { key: 'total', label: 'Total', values: values.map(v => v.toFixed(2)) },
];
const after = new Date('2027-01-20T10:00:00Z');

describe('buildDynamicsChart', () => {
    it('shows the last 12 of 24 months and pairs each with the same month a year earlier', () => {
        const values = Array.from({ length: 24 }, (_, i) => i + 1);
        const chart = buildDynamicsChart(months(24), total(values), 12, after);
        expect(chart.months).toEqual(months(24).slice(12));
        expect(chart.current).toEqual(values.slice(12));
        expect(chart.yearAgo).toEqual(values.slice(0, 12));
        expect([chart.firstYear, chart.lastYear]).toEqual([2026, 2026]);
    });

    it('shows 6 months but keeps the year-ago comparison twelve months back', () => {
        const values = Array.from({ length: 24 }, (_, i) => i + 1);
        const chart = buildDynamicsChart(months(24), total(values), 6, after);
        expect(chart.months).toEqual(months(24).slice(18));
        expect(chart.yearAgo).toEqual(values.slice(6, 12));
    });

    it('never draws a month after the current one and marks the current month incomplete', () => {
        const chart = buildDynamicsChart(
            months(24),
            total(Array.from({ length: 24 }, () => 5)),
            12,
            new Date('2026-10-15T10:00:00Z'),
        );
        expect(chart.current.slice(-2)).toEqual([null, null]);
        expect(chart.current[chart.current.length - 3]).toBe(5);
        expect(chart.incomplete).toBe(false);
        const live = buildDynamicsChart(
            months(24),
            total(Array.from({ length: 24 }, () => 5)),
            12,
            new Date('2026-12-15T10:00:00Z'),
        );
        expect(live.incomplete).toBe(true);
        expect(live.current[11]).toBe(5);
    });

    it('leaves the year-ago line empty where the window does not reach back', () => {
        const chart = buildDynamicsChart(
            months(15),
            total(Array.from({ length: 15 }, () => 3)),
            12,
            after,
        );
        expect(chart.yearAgo).toEqual([...Array.from({ length: 9 }, () => null), 3, 3, 3]);
    });

    it('sums the selected brands for both the current and the year-ago line', () => {
        const chart = buildDynamicsChart(
            months(24),
            [
                { key: 'a', label: 'A', values: Array.from({ length: 24 }, () => '10.00') },
                { key: 'b', label: 'B', values: Array.from({ length: 24 }, () => '5.00') },
            ],
            12,
            after,
        );
        expect(chart.current[0]).toBe(15);
        expect(chart.yearAgo[0]).toBe(15);
    });

    it('returns zeros for a card without series', () => {
        const chart = buildDynamicsChart(months(24), [], 12, after);
        expect(chart.current.every(v => v === 0)).toBe(true);
    });

    it('reports the years of a window that crosses a New Year', () => {
        const crossing = Array.from({ length: 24 }, (_, i) =>
            new Date(Date.UTC(2025, 3 + i, 1)).toISOString().slice(0, 10),
        );
        const chart = buildDynamicsChart(
            crossing,
            total(crossing.map(() => 1)),
            12,
            new Date('2027-03-20T10:00:00Z'),
        );
        expect([chart.firstYear, chart.lastYear]).toEqual([2026, 2027]);
        expect(yearsLabel(2026, 2027)).toBe('2026–2027');
        expect(yearsLabel(2026, 2026)).toBe('2026');
    });
});

describe('business month and window', () => {
    it('takes the month from the business time zone (UTC+3)', () => {
        expect(businessMonth(new Date('2026-12-31T22:00:00Z'))).toBe('2027-01');
        expect(dynamicsWindow(new Date('2026-12-31T22:00:00Z'))).toEqual({
            from: '2025-02-01T00:00:00.000Z',
            to: '2027-02-01T00:00:00.000Z',
        });
    });
});

describe('formatAxisTick', () => {
    const ru = { thousand: '{n} тыс.', million: '{n} млн.' };
    const en = { thousand: '{n}K', million: '{n}M' };

    it('writes thousands and millions with the localized unit', () => {
        expect(formatAxisTick(750_000, ru, 'ru-RU')).toBe('750 тыс.');
        expect(formatAxisTick(1_000_000, ru, 'ru-RU')).toBe('1 млн.');
        expect(formatAxisTick(2_500_000, ru, 'ru-RU')).toBe('2,5 млн.');
        expect(formatAxisTick(750_000, en, 'en-US')).toBe('750K');
        expect(formatAxisTick(2_500_000, en, 'en-US')).toBe('2.5M');
    });

    it('keeps small values and zero as they are', () => {
        expect(formatAxisTick(0, ru, 'ru-RU')).toBe('0');
        expect(formatAxisTick(250, en, 'en-US')).toBe('250');
    });
});
