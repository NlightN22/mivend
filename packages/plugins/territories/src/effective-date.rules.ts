// Pure day arithmetic of the effective-date policy (docs/territories.md, "Effective dates").
export function addDay(day: string): string {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}

export function firstDayOfNextMonth(day: string): string {
    const [year, month] = day.split('-').map(Number);
    return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

// The day after the approved period running today; with none, the first day of next month.
export function nextBoundary(today: string, latestApprovedEnd: string | null): string {
    return latestApprovedEnd ? addDay(latestApprovedEnd) : firstDayOfNextMonth(today);
}

// A date fixed earlier holds while it is not before the boundary of now; a late decision rolls forward.
export function rolledForward(planned: string, boundary: string): string {
    return planned > boundary ? planned : boundary;
}
