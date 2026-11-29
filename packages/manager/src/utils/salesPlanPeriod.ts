export const PERIOD_PRESETS = ['month', 'quarter', 'year', 'custom'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export interface PlanPeriod {
    start: string;
    end: string;
}

export type PeriodError = 'required' | 'endBeforeStart' | 'badYear' | 'tooLong';

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;
const MAX_DAYS = 366;

const pad = (n: number): string => String(n).padStart(2, '0');
const day = (year: number, month: number, date: number): string =>
    `${year}-${pad(month)}-${pad(date)}`;
const lastDay = (year: number, month: number): number =>
    new Date(Date.UTC(year, month, 0)).getUTCDate();

// A preset period: month 1-12, quarter 1-4 or the whole year, in the calendar days the plan is counted in.
export function presetPeriod(preset: PeriodPreset, year: number, index: number): PlanPeriod | null {
    if (preset === 'year') return { start: day(year, 1, 1), end: day(year, 12, 31) };
    if (preset === 'month') {
        return { start: day(year, index, 1), end: day(year, index, lastDay(year, index)) };
    }
    if (preset === 'quarter') {
        const first = (index - 1) * 3 + 1;
        return { start: day(year, first, 1), end: day(year, first + 2, lastDay(year, first + 2)) };
    }
    return null;
}

const dayNumber = (value: string): number => Date.parse(`${value}T00:00:00.000Z`) / 86_400_000;

// The first problem of a period, or null when it can be sent.
export function periodError(period: PlanPeriod | null, year?: number): PeriodError | null {
    if (year !== undefined && !(Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR)) {
        return 'badYear';
    }
    if (!period || !period.start || !period.end) return 'required';
    if (Number.isNaN(dayNumber(period.start)) || Number.isNaN(dayNumber(period.end)))
        return 'required';
    if (period.end < period.start) return 'endBeforeStart';
    if (dayNumber(period.end) - dayNumber(period.start) + 1 > MAX_DAYS) return 'tooLong';
    return null;
}

// The server takes a DateTime; a plan period is whole days, so each end is that day at UTC midnight.
export const asDateTime = (value: string): string => `${value}T00:00:00.000Z`;
