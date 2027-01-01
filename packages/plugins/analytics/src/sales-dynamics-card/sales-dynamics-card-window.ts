import { sumDecimals } from '../order-analytics/order-turnover-merge';
import type { SalesChange, SalesTurnoverRow } from '../sales-analytics/sales-metrics.types';
import type { CardTile } from './sales-dynamics-card';

export interface DateRange {
    from: Date;
    to: Date;
}

export interface MonthToDate {
    // Complete days of the current month: today's day minus one (0 on the first day).
    days: number;
    previousDays: number;
    yearAgoDays: number;
    current: DateRange;
    previous: DateRange;
    yearAgo: DateRange;
}

const BUSINESS_OFFSET_MS = 3 * 3_600_000;
const monthLength = (year: number, month: number): number =>
    new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

const range = (year: number, month: number, days: number): DateRange => {
    const length = Math.min(days, monthLength(year, month));
    return {
        from: new Date(Date.UTC(year, month, 1)),
        to: new Date(Date.UTC(year, month, 1 + length)),
    };
};

// Complete days 1..N (N = today's day minus one) against days 1..N of the previous month and of the same month a year
// ago (capped by their length, so 29 Feb counts as 28 Feb); null when the last month is already complete.
export function monthToDate(lastMonth: string, now: Date): MonthToDate | null {
    const today = new Date(now.getTime() + BUSINESS_OFFSET_MS);
    const year = today.getUTCFullYear();
    const month = today.getUTCMonth();
    if (lastMonth.slice(0, 7) !== new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7))
        return null;
    const days = today.getUTCDate() - 1;
    const previous = new Date(Date.UTC(year, month - 1, 1));
    const lengthOf = (y: number, m: number): number => Math.min(days, monthLength(y, m));
    return {
        days,
        previousDays: lengthOf(previous.getUTCFullYear(), previous.getUTCMonth()),
        yearAgoDays: lengthOf(year - 1, month),
        current: range(year, month, days),
        previous: range(previous.getUTCFullYear(), previous.getUTCMonth(), days),
        yearAgo: range(year - 1, month, days),
    };
}

// Amount strings may carry 0, 1 or more fraction digits; the result is in hundredths, half up.
export function units(amount: string): bigint {
    const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(amount.trim());
    if (!match || (match[2] === '' && !match[3]))
        throw new Error(`Not a decimal amount: "${amount}"`);
    const fraction = match[3] ?? '';
    const base = BigInt(`${match[2] || '0'}${fraction.slice(0, 2).padEnd(2, '0')}`);
    const up = fraction.length > 2 && fraction.charCodeAt(2) >= 53 ? 1n : 0n;
    return match[1] ? -(base + up) : base + up;
}

function fixed(value: bigint): string {
    const digits = (value < 0n ? -value : value).toString().padStart(3, '0');
    return `${value < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

// Percent of the absolute base, two digits, half up; empty when the base is zero.
function change(amount: string, base: string): SalesChange {
    const delta = units(amount) - units(base);
    const divisor = units(base) < 0n ? -units(base) : units(base);
    if (divisor === 0n) return { amount: base, delta: fixed(delta), percent: '' };
    const scaled = delta * 10000n;
    const half = scaled < 0n ? -divisor : divisor;
    return {
        amount: base,
        delta: fixed(delta),
        percent: fixed((scaled * 2n + half) / (divisor * 2n)),
    };
}

function totals(rows: readonly SalesTurnoverRow[]): Map<string, string> {
    const byCurrency = new Map<string, string>();
    for (const row of rows) {
        byCurrency.set(
            row.currency,
            sumDecimals(byCurrency.get(row.currency) ?? '0.00', row.netSales.amount, 2),
        );
    }
    return byCurrency;
}

export function monthToDateTiles(
    window: MonthToDate,
    current: readonly SalesTurnoverRow[],
    previous: readonly SalesTurnoverRow[],
    yearAgo: readonly SalesTurnoverRow[],
): Map<string, CardTile> {
    const [now, before, ago] = [totals(current), totals(previous), totals(yearAgo)];
    const tiles = new Map<string, CardTile>();
    for (const currency of new Set([...now.keys(), ...before.keys(), ...ago.keys()])) {
        const amount = now.get(currency) ?? '0.00';
        tiles.set(currency, {
            amount,
            previous: change(amount, before.get(currency) ?? '0.00'),
            yearAgo: change(amount, ago.get(currency) ?? '0.00'),
            windowDays: window.days,
            previousDays: window.previousDays < window.days ? window.previousDays : null,
            yearAgoDays: window.yearAgoDays < window.days ? window.yearAgoDays : null,
        });
    }
    return tiles;
}

// The first day of a month has no complete day yet: an explicit empty tile, no comparison.
const NO_BASE: SalesChange = { amount: '0.00', delta: '0.00', percent: '' };
export const DAY_ONE_TILE: CardTile = {
    amount: '0.00',
    previous: NO_BASE,
    yearAgo: NO_BASE,
    windowDays: 0,
};
