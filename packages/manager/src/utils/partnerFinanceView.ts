import type { PartnerFinanceCounterpartyView, PartnerFinanceView } from '../api/partnerFinance';

export const STALE_AFTER_DAYS = 2;
const DAY_MS = 86_400_000;

export type UsageVariant = 'normal' | 'warn' | 'danger';

export function staleDays(dataAsOf: string | null, now: Date = new Date()): number | null {
    if (!dataAsOf) return null;
    const days = Math.floor((now.getTime() - new Date(dataAsOf).getTime()) / DAY_MS);
    return days > STALE_AFTER_DAYS ? days : null;
}

export function usageVariant(used: number, limit: number): UsageVariant {
    if (limit <= 0) return 'normal';
    const share = used / limit;
    return share >= 1 ? 'danger' : share >= 0.8 ? 'warn' : 'normal';
}

// The figures of the limit currency first; currencies the counterparty also holds follow, never summed in.
export function otherCurrencies(
    row: PartnerFinanceCounterpartyView,
    limitCurrency: string,
): PartnerFinanceCounterpartyView['figures'] {
    return row.figures.filter(f => f.currency !== limitCurrency);
}

export function limitFigure(
    row: PartnerFinanceCounterpartyView,
    limitCurrency: string,
): PartnerFinanceCounterpartyView['figures'][number] | null {
    return row.figures.find(f => f.currency === limitCurrency) ?? null;
}

export function agingBuckets(c: PartnerFinanceView['currencies'][number]): Array<[string, number]> {
    return [
        ['notDue', c.notDueMinor],
        ['d1to30', c.overdue1to30Minor],
        ['d31to60', c.overdue31to60Minor],
        ['over60', c.overdueOver60Minor],
    ];
}
