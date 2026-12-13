export type SettlementInterval = 'month' | 'quarter' | 'half-year' | 'year' | 'end';

export interface SettlementPeriod {
    from: string;
    to: string;
}

const MONTHS: Record<Exclude<SettlementInterval, 'end'>, number> = {
    month: 1,
    quarter: 3,
    'half-year': 6,
    year: 12,
};

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const addMonths = (day: string, months: number): Date => {
    const d = new Date(`${day}T00:00:00Z`);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate()));
};

// Periods of the agreement that ended before `today`, counted from the start of the agreement; the last one is cut at its end.
export function dueSettlementPeriods(
    periodFrom: string,
    periodTo: string,
    interval: SettlementInterval,
    today: string,
): SettlementPeriod[] {
    const periods: SettlementPeriod[] = [];
    let from = periodFrom;
    for (let i = 1; from <= periodTo; i++) {
        const next = interval === 'end' ? null : addMonths(periodFrom, MONTHS[interval] * i);
        const dayBeforeNext = next ? new Date(next.getTime() - 86_400_000) : null;
        const to = dayBeforeNext && iso(dayBeforeNext) < periodTo ? iso(dayBeforeNext) : periodTo;
        if (to >= today) break;
        periods.push({ from, to });
        from = iso(new Date(new Date(`${to}T00:00:00Z`).getTime() + 86_400_000));
    }
    return periods;
}
