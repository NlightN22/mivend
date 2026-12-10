import { sumDecimals } from '../order-analytics/order-turnover-merge';
import type { SliceTurnoverRow } from '../order-slices/order-slices.types';

export interface TurnoverMonth {
    // First day of the month, YYYY-MM-DD.
    month: string;
    amount: string;
    orderCount: number | null;
}

export const SERIES_MONTHS = 12;

const iso = (date: Date): string => date.toISOString().slice(0, 10);

// The last `SERIES_MONTHS` calendar months in UTC, the current one included; `to` is exclusive.
export function seriesWindow(now: Date): { from: Date; to: Date; months: string[] } {
    const start = (offset: number): Date =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
    const months = Array.from({ length: SERIES_MONTHS }, (_, i) =>
        iso(start(i - (SERIES_MONTHS - 1))),
    );
    return { from: start(1 - SERIES_MONTHS), to: start(1), months };
}

// A month without sales has no row: it is a zero here; rows of other currencies are never added.
export function fillMonths(
    months: readonly string[],
    rows: readonly SliceTurnoverRow[],
    currency: string,
): TurnoverMonth[] {
    const sums = new Map<string, string>();
    for (const row of rows) {
        if (row.currency !== currency || !row.periodStart) continue;
        const key = iso(row.periodStart);
        sums.set(key, sumDecimals(sums.get(key) ?? '0.00', row.productAmount, 2));
    }
    return months.map(month => ({
        month,
        amount: sums.get(month) ?? '0.00',
        orderCount: null,
    }));
}
