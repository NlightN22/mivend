// The amount window of the list in days; the service default of 90 days for a new customer is the same length.
export const AMOUNT_WINDOW_DAYS = 90;

export interface DayWindow {
    from: Date;
    to: Date;
    asOf: Date;
}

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

// The instant a calendar day (year, month 1-12, day; may overflow) starts in the time zone.
function dayStart(year: number, month: number, day: number, timeZone: string): Date {
    const wanted = Date.UTC(year, month - 1, day);
    let instant = wanted;
    for (let i = 0; i < 2; i += 1) {
        const p = parts(instant, timeZone);
        instant -= Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - wanted;
    }
    return new Date(instant);
}

// Whole local days, so every page of one list sends the same request and the service cache answers it.
export function dayWindow(now: Date, timeZone: string): DayWindow {
    return dayWindowOf(now, timeZone, AMOUNT_WINDOW_DAYS, 0);
}

// The window of `days` whole days ending `endsDaysAgo` days before the end of today.
export function dayWindowOf(
    now: Date,
    timeZone: string,
    days: number,
    endsDaysAgo: number,
): DayWindow {
    const today = parts(now.getTime(), timeZone);
    const at = (offset: number): Date =>
        dayStart(today.year, today.month, today.day + offset, timeZone);
    return { from: at(1 - endsDaysAgo - days), to: at(1 - endsDaysAgo), asOf: at(0) };
}
