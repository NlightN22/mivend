import { DYNAMICS_MONTHS } from './salesDynamics';

export interface DynamicsSeriesInput {
    key: string;
    label: string;
    values: string[];
}

export interface DynamicsChartData {
    months: string[];
    series: Array<{ key: string; label: string; values: number[] }>;
    // Total of the same months one year earlier; null where the window does not reach back.
    yearAgo: Array<number | null>;
    // 3-month moving average of the current total; null until three months are known.
    trend: Array<number | null>;
}

const sumAt = (series: DynamicsSeriesInput[], index: number): number =>
    series.reduce((sum, s) => sum + Number(s.values[index] ?? 0), 0);

export function buildDynamicsChart(
    months: readonly string[],
    series: DynamicsSeriesInput[],
    shown: number = DYNAMICS_MONTHS,
): DynamicsChartData {
    const first = Math.max(months.length - shown, 0);
    const totals = months.map((_, i) => sumAt(series, i));
    const average = (i: number): number | null =>
        i < 2 ? null : (totals[i] + totals[i - 1] + totals[i - 2]) / 3;
    const indexes = months.map((_, i) => i).slice(first);
    return {
        months: months.slice(first),
        series: series.map(s => ({
            key: s.key,
            label: s.label,
            values: s.values.slice(first).map(Number),
        })),
        yearAgo: indexes.map(i => (i - shown >= 0 ? totals[i - shown] : null)),
        trend: indexes.map(average),
    };
}
