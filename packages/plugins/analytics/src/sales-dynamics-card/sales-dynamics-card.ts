import { sumDecimals } from '../order-analytics/order-turnover-merge';
import type {
    SalesChange,
    SalesDynamicsRow,
    SalesTurnoverRow,
} from '../sales-analytics/sales-metrics.types';

export interface CardSeries {
    key: string;
    label: string;
    // One decimal string per month of the window, "0.00" for a month without sales.
    values: string[];
}

export interface CardTile {
    amount: string;
    previous: SalesChange;
    yearAgo: SalesChange;
    // Set when the tile compares days 1..N of an incomplete month; null for a whole month.
    windowDays?: number | null;
    // Set when the compared month is shorter than the window and only its own days were read.
    previousDays?: number | null;
    yearAgoDays?: number | null;
}

export interface CardCurrency {
    currency: string;
    series: CardSeries[];
    tile: CardTile | null;
}

const iso = (date: Date): string => date.toISOString().slice(0, 10);

// Whole UTC months from `from` (inclusive) to `to` (exclusive); null when the window is not whole months.
export function monthWindow(from: Date, to: Date): string[] | null {
    const whole = (d: Date): boolean =>
        d.getUTCDate() === 1 && d.getUTCHours() + d.getUTCMinutes() + d.getUTCSeconds() === 0;
    if (!whole(from) || !whole(to) || to <= from) return null;
    const months: string[] = [];
    for (
        let d = new Date(from);
        d < to;
        d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
    ) {
        months.push(iso(d));
    }
    return months;
}

// Months without documents have no row: they are zeros. One entry per currency, currencies are never added.
export function buildCurrencies(
    months: readonly string[],
    rows: readonly SalesTurnoverRow[],
    labelOf: (dimensionId: string) => string,
    dynamics: readonly SalesDynamicsRow[],
    monthToDateTiles: ReadonlyMap<string, CardTile> = new Map(),
): CardCurrency[] {
    const sums = new Map<string, Map<string, Map<string, string>>>();
    for (const row of rows) {
        if (!row.periodStart) continue;
        const byKey = sums.get(row.currency) ?? new Map<string, Map<string, string>>();
        const byMonth = byKey.get(row.dimensionId) ?? new Map<string, string>();
        const month = iso(row.periodStart);
        byMonth.set(month, sumDecimals(byMonth.get(month) ?? '0.00', row.netSales.amount, 2));
        byKey.set(row.dimensionId, byMonth);
        sums.set(row.currency, byKey);
    }
    const tiles = new Map<string, CardTile>(monthToDateTiles);
    for (const row of dynamics) {
        const held = tiles.get(row.currency);
        tiles.set(
            row.currency,
            held ? held : { amount: row.amount, previous: row.previous, yearAgo: row.yearAgo },
        );
    }
    const currencies = new Set([...sums.keys(), ...tiles.keys()]);
    return [...currencies].sort().map(currency => ({
        currency,
        series: [...(sums.get(currency) ?? new Map()).entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, byMonth]) => ({
                key: key || 'total',
                label: labelOf(key),
                values: months.map(m => byMonth.get(m) ?? '0.00'),
            })),
        tile: tiles.get(currency) ?? null,
    }));
}
