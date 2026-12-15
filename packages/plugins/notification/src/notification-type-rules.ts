const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDay(value: string): boolean {
    return ISO_DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
}

// The database CURRENT_DATE runs in UTC; a local-time date here would run ahead of it for hours.
export function todayIso(now: Date = new Date()): string {
    return now.toISOString().slice(0, 10);
}

// No date: not sent. A date: sent on that day and after.
export function isEnabledOn(enabledFrom: string | null | undefined, today: string): boolean {
    return !!enabledFrom && enabledFrom <= today;
}
