import { UserInputError } from '@vendure/core';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function assertIsoDay(value: string, field: string): string {
    const valid =
        ISO_DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
    if (!valid) throw new UserInputError(`${field} must be a calendar day YYYY-MM-DD`);
    return value;
}

// The business day in the process zone (TZ is set to the business zone), never the UTC date.
export function localIsoDay(now: Date = new Date()): string {
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
