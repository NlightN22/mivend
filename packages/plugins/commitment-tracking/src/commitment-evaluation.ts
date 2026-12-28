export const GRACE_MAX_DAYS = 30;
export const TAIL_DAYS = 90;
export const MANAGER_RATIO = 0.7;
export const CLIENT_RATIO = 0.5;
export const UNREACHABLE_FACTOR = 2;
export const REPEAT_DAYS = 14;
export const FORECAST_DAYS = 7;
export const SNAPSHOT_MAX_AGE_MS = 6 * 3_600_000;

export type FactLevel = 'GRACE' | 'ON_TRACK' | 'BEHIND' | 'CRITICAL';

export interface EvaluationInput {
    target: number;
    // Consumed from the period start to today.
    consumed: number;
    // Consumed over the trailing window; read only for periods over 90 days.
    tailConsumed: number | null;
    from: string;
    to: string;
    today: string;
}

export interface Evaluation {
    level: FactLevel;
    ratio: number | null;
    planToDate: number;
    projected: number;
    paceActual: number;
    paceRequired: number;
    unreachable: boolean;
}

const DAY_MS = 86_400_000;
const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

export const daysInPeriod = (from: string, to: string): number =>
    dayNumber(to) - dayNumber(from) + 1;

export const addDaysIso = (date: string, days: number): string =>
    new Date((dayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);

export const isInPeriod = (from: string, to: string, today: string): boolean =>
    today >= from && today <= to;

export const graceDays = (periodDays: number): number =>
    Math.min(GRACE_MAX_DAYS, Math.floor(periodDays / 4));

export const usesTail = (periodDays: number): boolean => periodDays > TAIL_DAYS;

// The trailing window ends today and never starts before the period.
export function tailWindow(
    from: string,
    today: string,
): { from: string; to: string; days: number } {
    const start = addDaysIso(today, -(TAIL_DAYS - 1));
    const first = start < from ? from : start;
    return { from: first, to: today, days: daysInPeriod(first, today) };
}

// The caller has checked that today lies inside the period.
export function evaluate(input: EvaluationInput): Evaluation {
    const periodDays = daysInPeriod(input.from, input.to);
    const elapsed = daysInPeriod(input.from, input.today);
    const remainingDays = Math.max(periodDays - elapsed, 1);
    const planToDate = (input.target * elapsed) / periodDays;
    const tail = usesTail(periodDays) && input.tailConsumed !== null;
    const paceActual = tail
        ? (input.tailConsumed as number) / tailWindow(input.from, input.today).days
        : input.consumed / elapsed;
    const remaining = Math.max(input.target - input.consumed, 0);
    const paceRequired = remaining / remainingDays;
    const projected = input.consumed + paceActual * (periodDays - elapsed);
    const base = { planToDate, projected, paceActual, paceRequired };
    if (elapsed < graceDays(periodDays)) {
        return { ...base, level: 'GRACE', ratio: null, unreachable: false };
    }
    const ratio = input.consumed / planToDate;
    const unreachable = remaining > 0 && paceRequired > UNREACHABLE_FACTOR * paceActual;
    const level: FactLevel =
        ratio < CLIENT_RATIO ? 'CRITICAL' : ratio < MANAGER_RATIO ? 'BEHIND' : 'ON_TRACK';
    return { ...base, level, ratio, unreachable };
}

export const needsManagerReminder = (level: FactLevel): boolean =>
    level === 'BEHIND' || level === 'CRITICAL';

export const needsClientReminder = (level: FactLevel): boolean => level === 'CRITICAL';

// A null last time means it was never sent.
export function repeatDue(last: Date | null, now: Date): boolean {
    return last === null || now.getTime() - last.getTime() >= REPEAT_DAYS * DAY_MS;
}

export const snapshotStale = (snapshotAt: Date, now: Date): boolean =>
    now.getTime() - snapshotAt.getTime() > SNAPSHOT_MAX_AGE_MS;

export const daysLeft = (to: string, today: string): number => dayNumber(to) - dayNumber(today);

export const monthStart = (day: string): string => `${day.slice(0, 7)}-01`;

// Projected fulfilment at the end of the period: the actual pace carried to the end date, as a share of the target.
export const forecastRatio = (projected: number, target: number): number | null =>
    target > 0 ? projected / target : null;

// One warning, in the last week, for a judged commitment that is projected to fall short.
export function forecastWarningDue(
    level: FactLevel,
    ratio: number | null,
    left: number,
    alreadyWarned: boolean,
): boolean {
    return (
        !alreadyWarned &&
        level !== 'GRACE' &&
        left >= 0 &&
        left <= FORECAST_DAYS &&
        ratio !== null &&
        ratio < 1
    );
}
