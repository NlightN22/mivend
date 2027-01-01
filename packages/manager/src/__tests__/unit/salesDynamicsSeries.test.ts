import { describe, expect, it } from 'vitest';
import { buildDynamicsChart } from '../../api/salesDynamicsSeries';

const month = (i: number): string => new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10);
const months = (n: number): string[] => Array.from({ length: n }, (_, i) => month(i));
const total = (values: number[]): Array<{ key: string; label: string; values: string[] }> => [
    { key: 'total', label: 'Total', values: values.map(v => v.toFixed(2)) },
];

describe('buildDynamicsChart', () => {
    it('shows the last 12 of 24 months and pairs each with the same month a year earlier', () => {
        const values = Array.from({ length: 24 }, (_, i) => i + 1);
        const chart = buildDynamicsChart(months(24), total(values));
        expect(chart.months).toEqual(months(24).slice(12));
        expect(chart.series[0].values).toEqual(values.slice(12));
        expect(chart.yearAgo).toEqual(values.slice(0, 12));
    });

    it('averages three months, using months before the shown year, with zeros counted', () => {
        const values = Array.from({ length: 24 }, () => 0);
        values[10] = 30;
        values[12] = 60;
        const chart = buildDynamicsChart(months(24), total(values));
        expect(chart.trend[0]).toBe(30);
        expect(chart.trend[1]).toBe(20);
        expect(chart.trend[2]).toBe(20);
    });

    it('leaves the year-ago line and the first trend points empty when the window is short', () => {
        const chart = buildDynamicsChart(months(15), total(Array.from({ length: 15 }, () => 3)));
        expect(chart.months).toHaveLength(12);
        expect(chart.yearAgo).toEqual([...Array.from({ length: 9 }, () => null), 3, 3, 3]);
        expect(chart.trend[0]).toBe(3);
        const tiny = buildDynamicsChart(months(2), total([1, 2]));
        expect(tiny.trend).toEqual([null, null]);
        expect(tiny.yearAgo).toEqual([null, null]);
    });

    it('sums brands for the comparison and the trend, keeps one bar series per brand', () => {
        const chart = buildDynamicsChart(months(24), [
            { key: 'a', label: 'A', values: Array.from({ length: 24 }, () => '10.00') },
            { key: 'b', label: 'B', values: Array.from({ length: 24 }, () => '5.00') },
        ]);
        expect(chart.series).toHaveLength(2);
        expect(chart.yearAgo[0]).toBe(15);
        expect(chart.trend[11]).toBe(15);
    });

    it('returns no series for a card without sales', () => {
        const chart = buildDynamicsChart(months(24), []);
        expect(chart.series).toEqual([]);
        expect(chart.yearAgo.every(v => v === 0)).toBe(true);
    });
});
