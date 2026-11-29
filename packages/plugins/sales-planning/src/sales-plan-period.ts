const parts = (instant: number, timeZone: string): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const part of new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
    }).formatToParts(new Date(instant))) {
        if (part.type !== 'literal') out[part.type] = Number(part.value);
    }
    return out;
};

export const businessTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

// The instant a calendar day starts in the business time zone (the day the plan period is counted in).
export function localDayStart(day: string, timeZone: string): Date {
    const [year, month, date] = day.split('-').map(Number);
    const wanted = Date.UTC(year, month - 1, date);
    let instant = wanted;
    for (let i = 0; i < 2; i += 1) {
        const p = parts(instant, timeZone);
        const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
        instant -= shown - wanted;
    }
    return new Date(instant);
}

// Both ends are local midnights: the period start and the day after the period end.
export function periodBounds(
    periodStart: string,
    periodEnd: string,
    timeZone: string,
): { from: Date; to: Date } {
    const [year, month, date] = periodEnd.split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
    return { from: localDayStart(periodStart, timeZone), to: localDayStart(next, timeZone) };
}
