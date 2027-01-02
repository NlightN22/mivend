import type { ManagerPerformanceRow } from '../manager-card/manager-performance-rules';
import { monthBounds } from '../gap/month-bounds';

export type PlanFactDailyState =
    | 'OK'
    | 'NO_PLAN'
    | 'FORBIDDEN'
    | 'UNSUPPORTED'
    | 'HIDDEN'
    | 'UNAVAILABLE';

export interface PlanFactDailyPoint {
    day: string;
    cumulative: number;
}

const UNSUPPORTED_REASONS = new Set([
    'unsupported filter',
    'empty slice set',
    'no fact source',
    'sales basis only',
]);

// Plans are monthly: a line is offered for the month only when its plan lies inside it.
export function monthlyTurnoverLines(
    rows: readonly ManagerPerformanceRow[],
    month: string,
): ManagerPerformanceRow[] {
    const { from, to } = monthBounds(month);
    return rows.filter(
        row =>
            row.unit === 'money' &&
            row.factSource === 'turnover' &&
            row.periodStart >= from &&
            row.periodEnd <= to,
    );
}

// Why a line has no month figure, as a state the chart names in plain text.
export function stateOfMissingFact(reason: string | null): PlanFactDailyState {
    if (reason === 'customers hidden') return 'HIDDEN';
    if (reason === 'no analytics right') return 'FORBIDDEN';
    if (reason && UNSUPPORTED_REASONS.has(reason)) return 'UNSUPPORTED';
    return 'UNAVAILABLE';
}

// One point per day from the first of the month up to the as-of day (inclusive); a day without sales carries the total on.
export function cumulativeByDay(
    month: string,
    asOf: string,
    perDay: ReadonlyMap<string, number>,
): PlanFactDailyPoint[] {
    const { from, to } = monthBounds(month);
    const last = asOf < to ? asOf : to;
    const points: PlanFactDailyPoint[] = [];
    let total = 0;
    for (
        let day = from;
        day <= last;
        day = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
    ) {
        total += perDay.get(day) ?? 0;
        points.push({ day, cumulative: total });
    }
    return points;
}
