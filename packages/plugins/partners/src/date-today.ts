export function todayIso(now: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA').format(now);
}
