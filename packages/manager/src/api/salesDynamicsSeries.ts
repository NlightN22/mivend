import { businessMonth, DYNAMICS_MONTHS } from './salesDynamics';

export interface DynamicsSeriesInput {
    key: string;
    label: string;
    values: string[];
}

export interface DynamicsChartData {
    months: string[];
    // Sum of the given series; null for a month after the current one, so the line stops at the current month.
    current: Array<number | null>;
    // The same months one year earlier; null where the window does not reach back.
    yearAgo: Array<number | null>;
    // The last shown month is the current, not yet finished one.
    incomplete: boolean;
    firstYear: number;
    lastYear: number;
}

const sumAt = (series: DynamicsSeriesInput[], index: number): number =>
    series.reduce((sum, s) => sum + Number(s.values[index] ?? 0), 0);

export function buildDynamicsChart(
    months: readonly string[],
    series: DynamicsSeriesInput[],
    shown: number = DYNAMICS_MONTHS,
    now: Date = new Date(),
): DynamicsChartData {
    const first = Math.max(months.length - shown, 0);
    const today = businessMonth(now);
    const totals = months.map((_, i) => sumAt(series, i));
    const indexes = months.map((_, i) => i).slice(first);
    const last = months[months.length - 1] ?? '';
    return {
        months: months.slice(first),
        current: indexes.map(i => (months[i].slice(0, 7) > today ? null : totals[i])),
        yearAgo: indexes.map(i => (i - DYNAMICS_MONTHS >= 0 ? totals[i - DYNAMICS_MONTHS] : null)),
        incomplete: last.slice(0, 7) === today,
        firstYear: Number((months[first] ?? last).slice(0, 4)),
        lastYear: Number(last.slice(0, 4)),
    };
}

// One year or a span of two ("2026–2027") when the shown months cross a New Year.
export function yearsLabel(first: number, last: number): string {
    return first === last ? String(last) : `${first}–${last}`;
}
