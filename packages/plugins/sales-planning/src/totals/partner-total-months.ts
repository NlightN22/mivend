// Ranges of whole days; `to` is the last day, inclusive.
export interface DayRange {
    from: string;
    to: string;
}

const DAY_MS = 86_400_000;
const dayNumber = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const isoDay = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

export const dayBefore = (iso: string): string => isoDay(dayNumber(iso) - 1);

// Months (YYYY-MM) with a day that is wanted (inside the period and one of `wanted`) and not covered.
export function uncoveredMonths(
    period: DayRange,
    wanted: readonly DayRange[],
    covered: readonly DayRange[],
): string[] {
    const within = (ranges: readonly DayRange[], day: number): boolean =>
        ranges.some(r => day >= dayNumber(r.from) && day <= dayNumber(r.to));
    const months = new Set<string>();
    for (let day = dayNumber(period.from); day <= dayNumber(period.to); day += 1) {
        if (within(wanted, day) && !within(covered, day)) months.add(isoDay(day).slice(0, 7));
    }
    return [...months];
}
