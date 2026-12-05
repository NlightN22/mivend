import { activeTag } from '../i18n/format';

// Slice members and KPI validity are whole months: a month input ('2026-12') maps to its first or last day.
const pad = (n: number): string => String(n).padStart(2, '0');

export const isMonth = (value: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function monthStart(month: string): string {
    return `${month}-01`;
}

export function monthEnd(month: string): string {
    const [year, m] = month.split('-').map(Number);
    return `${month}-${pad(new Date(Date.UTC(year, m, 0)).getUTCDate())}`;
}

// The month an ISO date (or DateTime) falls in, as the month input shows it.
export const monthOf = (value: string): string => value.slice(0, 7);

export const asDateTime = (day: string): string => `${day}T00:00:00.000Z`;

export function formatMonth(value: string): string {
    const [year, month] = monthOf(value).split('-').map(Number);
    return new Intl.DateTimeFormat(activeTag(), {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export type MonthRangeError = 'fromRequired' | 'badMonth' | 'endBeforeStart';

// A member or KPI range: the start month is required where `fromRequired` is asked, the end is optional (open).
export function monthRangeError(
    from: string,
    to: string,
    fromRequired = true,
): MonthRangeError | null {
    if (fromRequired && !from) return 'fromRequired';
    if ((from && !isMonth(from)) || (to && !isMonth(to))) return 'badMonth';
    if (from && to && to < from) return 'endBeforeStart';
    return null;
}

export const currentMonth = (now: Date = new Date()): string =>
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;

// Product rules end by whole months: validTo is the first day after the last month the rule applies in.
export function lastMonthOfRule(validTo: string): string {
    const [year, month] = monthOf(validTo).split('-').map(Number);
    return month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`;
}

export function ruleEndAfterMonth(month: string): string {
    const [year, m] = month.split('-').map(Number);
    return m === 12 ? `${year + 1}-01-01` : `${year}-${pad(m + 1)}-01`;
}
