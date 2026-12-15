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

function endOfPeriod(
    periodFrom: string,
    periodTo: string,
    interval: SettlementInterval,
    index: number,
): string {
    if (interval === 'end') return periodTo;
    const next = addMonths(periodFrom, MONTHS[interval] * index);
    const end = iso(new Date(next.getTime() - 86_400_000));
    return end < periodTo ? end : periodTo;
}

// The end of the settlement period running on `day`, the first one before the start, the program end after it.
export function settlementPeriodEnd(
    periodFrom: string,
    periodTo: string,
    interval: SettlementInterval,
    day: string,
): string {
    let index = 1;
    let end = endOfPeriod(periodFrom, periodTo, interval, index);
    while (end < day && end < periodTo) end = endOfPeriod(periodFrom, periodTo, interval, ++index);
    return end;
}

const NEVER = '9999-12-31';

// The settlement interval a day of the agreement falls into.
export const periodOf = (
    periodFrom: string,
    periodTo: string,
    interval: SettlementInterval,
    day: string,
): SettlementPeriod => {
    const all = dueSettlementPeriods(periodFrom, periodTo, interval, NEVER);
    return all.find(p => day <= p.to) ?? all[all.length - 1];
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
        const to = endOfPeriod(periodFrom, periodTo, interval, i);
        if (to >= today) break;
        periods.push({ from, to });
        from = iso(new Date(new Date(`${to}T00:00:00Z`).getTime() + 86_400_000));
    }
    return periods;
}
