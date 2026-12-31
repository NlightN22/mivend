import { splitByWeights } from './allocation-rules';
import type { CycleMethod } from './entities/sales-partner-cycle-window.entity';

export const MAX_WINDOW_MONTHS = 12;

export type CycleWindowErrorCode =
    | 'CYCLE_WINDOW_OVERLAP'
    | 'CYCLE_WINDOW_RANGE'
    | 'CYCLE_WINDOW_EXPECTED_MONTH'
    | 'CYCLE_WINDOW_TARGET';

export class CycleWindowError extends Error {
    constructor(readonly code: CycleWindowErrorCode) {
        super(code);
    }
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])-01$/;

// The first days of the months from start to end inclusive; both must be a first day, one to twelve months.
export function monthsBetween(start: string, end: string): string[] {
    const a = MONTH.exec(start);
    const b = MONTH.exec(end);
    if (!a || !b) throw new CycleWindowError('CYCLE_WINDOW_RANGE');
    const count = (Number(b[1]) - Number(a[1])) * 12 + Number(b[2]) - Number(a[2]) + 1;
    if (count < 1 || count > MAX_WINDOW_MONTHS) throw new CycleWindowError('CYCLE_WINDOW_RANGE');
    return Array.from({ length: count }, (_, i) => {
        const index = Number(a[1]) * 12 + Number(a[2]) - 1 + i;
        return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
    });
}

export const lastDayOf = (month: string): string => {
    const [year, mon] = month.split('-').map(Number);
    return new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
};

export const sameMonthLastYear = (month: string): { from: string; to: string } => {
    const from = `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
    return { from, to: lastDayOf(from) };
};

export interface SpreadInput {
    months: readonly string[];
    target: number;
    method: CycleMethod;
    expectedMonth: string | null;
    // history only: the fact of each month one year earlier.
    history?: ReadonlyMap<string, number>;
}

// The target over the months; the sum is the target, rounding is the largest remainder.
export function spreadWindow(input: SpreadInput): Map<string, number> {
    const { months, method } = input;
    if (!Number.isSafeInteger(input.target) || input.target < 0) {
        throw new CycleWindowError('CYCLE_WINDOW_TARGET');
    }
    if (method === 'expected' && (!input.expectedMonth || !months.includes(input.expectedMonth))) {
        throw new CycleWindowError('CYCLE_WINDOW_EXPECTED_MONTH');
    }
    const weight = (month: string): number =>
        method === 'even'
            ? 1
            : method === 'expected'
              ? month === input.expectedMonth
                  ? 1
                  : 0
              : (input.history?.get(month) ?? 0);
    return splitByWeights(
        input.target,
        months.map(month => ({ key: month, weight: weight(month) })),
    );
}

export interface ProgressMonth {
    month: string;
    plan: number;
    fact: number | null;
}

export interface ProgressRow extends ProgressMonth {
    cumulativePlan: number;
    // Null from the first month whose fact is unknown: a gap never reads as zero.
    cumulativeFact: number | null;
}

export function windowProgress(months: readonly ProgressMonth[]): ProgressRow[] {
    let plan = 0;
    let fact: number | null = 0;
    return months.map(row => {
        plan += row.plan;
        fact = fact === null || row.fact === null ? null : fact + row.fact;
        return { ...row, cumulativePlan: plan, cumulativeFact: fact };
    });
}
