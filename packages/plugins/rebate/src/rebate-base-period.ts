import { dueSettlementPeriods, type SettlementInterval } from './rebate-periods';

const DAY_MS = 86_400_000;

const date = (day: string): Date => new Date(`${day}T00:00:00Z`);
const day = (value: Date): string => value.toISOString().slice(0, 10);
const addDays = (value: Date, days: number): Date => new Date(value.getTime() + days * DAY_MS);
const monthStart = (value: Date): boolean => value.getUTCDate() === 1;
const monthEnd = (value: Date): boolean => monthStart(addDays(value, 1));

// Keeps a month end a month end and never spills into the next month.
function shiftMonths(value: Date, months: number): Date {
    const year = value.getUTCFullYear();
    const month = value.getUTCMonth() + months;
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const wanted = monthEnd(value) ? last : Math.min(value.getUTCDate(), last);
    return new Date(Date.UTC(year, month, wanted));
}

// 'previous' is the period of the same length right before: whole months by months, anything else by days.
export function basePeriodOf(
    kind: string,
    periodFrom: string,
    periodTo: string,
): { from: string; to: string } {
    const from = date(periodFrom);
    const to = date(periodTo);
    if (kind === 'year-before') {
        return { from: day(shiftMonths(from, -12)), to: day(shiftMonths(to, -12)) };
    }
    const end = addDays(from, -1);
    if (monthStart(from) && monthEnd(to)) {
        const months =
            (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
            to.getUTCMonth() -
            from.getUTCMonth() +
            1;
        return { from: day(shiftMonths(from, -months)), to: day(end) };
    }
    const length = (to.getTime() - from.getTime()) / DAY_MS;
    return { from: day(addDays(end, -length)), to: day(end) };
}

// A base that reaches into the interval it judges would compare the turnover with itself.
export function baseOverlapsInterval(
    kind: string,
    periodFrom: string,
    periodTo: string,
    interval: SettlementInterval,
): boolean {
    return dueSettlementPeriods(periodFrom, periodTo, interval, '9999-12-31').some(
        p => basePeriodOf(kind, p.from, p.to).to >= p.from,
    );
}
