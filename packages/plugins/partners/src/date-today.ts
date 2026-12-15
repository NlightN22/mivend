// The database CURRENT_DATE runs in UTC; a local-time date here would run ahead of it for hours.
export function todayIso(now: Date = new Date()): string {
    return now.toISOString().slice(0, 10);
}
