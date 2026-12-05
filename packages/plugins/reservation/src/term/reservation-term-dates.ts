const DAY_MS = 24 * 60 * 60 * 1000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Calendar dates are the server's local days: reservation timestamps carry no zone.
export function localDate(value: Date): string {
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function dayNumber(date: string): number | null {
    const match = DATE.exec(date);
    if (!match) return null;
    const [, y, m, d] = match.map(Number);
    const utc = Date.UTC(y!, m! - 1, d);
    return new Date(utc).toISOString().slice(0, 10) === date ? utc / DAY_MS : null;
}

export function addDays(value: Date, days: number): Date {
    const result = new Date(value);
    result.setDate(result.getDate() + days);
    return result;
}

export interface Extension {
    addedDays: number;
    targetExpiresAt: Date;
}

// Null unless the date is a real day after both today and the current end; the time of day is kept.
export function planExtension(
    currentExpiresAt: Date,
    newEndDate: string,
    now: Date,
): Extension | null {
    const target = dayNumber(newEndDate);
    const current = dayNumber(localDate(currentExpiresAt))!;
    if (target === null || target <= current || target <= dayNumber(localDate(now))!) return null;
    const addedDays = target - current;
    return { addedDays, targetExpiresAt: addDays(currentExpiresAt, addedDays) };
}

// Whole days from the order's first reserve to the new end, at least one.
export function totalDaysFrom(firstReservedAt: Date, expiresAt: Date): number {
    return Math.max(1, Math.round((expiresAt.getTime() - firstReservedAt.getTime()) / DAY_MS));
}

// A late decision never makes the total longer than the one approved, counted from the first reserve.
export function confirmTerm(
    term: { requestedDays: number; totalDays: number },
    firstReservedAt: Date | null,
    now: Date,
): { days: number; end: Date } {
    if (!firstReservedAt) {
        return { days: term.requestedDays, end: addDays(now, term.requestedDays) };
    }
    const elapsed = (now.getTime() - firstReservedAt.getTime()) / DAY_MS;
    const days = Math.min(term.requestedDays, Math.round(term.totalDays - elapsed));
    return { days, end: addDays(now, Math.max(0, days)) };
}
