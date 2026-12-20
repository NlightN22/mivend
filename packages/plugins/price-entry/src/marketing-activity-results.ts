const DAY_MS = 86_400_000;
const SCALE = 6;

const dayStart = (value: Date): number => Math.floor(value.getTime() / DAY_MS) * DAY_MS;

export interface ResultsWindow {
    from: Date;
    // Both ends are exclusive.
    to: Date;
    previousFrom: Date;
    previousTo: Date;
}

// The completed days of the activity and the same number of days right before it; null until a day has passed.
export function resultsWindow(
    periodFrom: Date,
    periodTo: Date,
    now: Date = new Date(),
): ResultsWindow | null {
    const from = dayStart(periodFrom);
    const to = Math.min(dayStart(periodTo) + DAY_MS, dayStart(now));
    if (to <= from) return null;
    return {
        from: new Date(from),
        to: new Date(to),
        previousFrom: new Date(from - (to - from)),
        previousTo: new Date(from),
    };
}

// What the percent took off sales already counted net of it: sales × p / (100 − p). Integers only, never floats.
export function discountCost(sales: string, percent: number): string | null {
    if (percent <= 0 || percent >= 100) return null;
    const [whole, fraction = ''] = sales.replace('-', '').split('.');
    const units = BigInt(whole + fraction.padEnd(SCALE, '0').slice(0, SCALE)) * BigInt(percent);
    const divisor = BigInt(100 - percent) * BigInt(10) ** BigInt(SCALE - 2);
    const cents = (units + divisor / BigInt(2)) / divisor;
    const text = cents.toString().padStart(3, '0');
    const sign = sales.startsWith('-') && cents > BigInt(0) ? '-' : '';
    return `${sign}${text.slice(0, -2)}.${text.slice(-2)}`;
}

export interface ResultsLine {
    currency: string;
    sales: string;
    previousSales: string;
    discountCost: string | null;
}

type Figures = ReadonlyArray<{ currency: string; amount: string }>;

// A currency absent from a complete answer had no sales in that period.
export function resultLines(
    current: Figures,
    previous: Figures,
    percent: number | null,
): ResultsLine[] {
    const amounts = (figures: Figures): Map<string, string> =>
        new Map(figures.map(f => [f.currency, f.amount]));
    const now = amounts(current);
    const before = amounts(previous);
    return [...new Set([...now.keys(), ...before.keys()])].sort().map(currency => {
        const sales = now.get(currency) ?? '0.00';
        return {
            currency,
            sales,
            previousSales: before.get(currency) ?? '0.00',
            discountCost: percent === null ? null : discountCost(sales, percent),
        };
    });
}

// Whole minor units as a decimal string with two places, as the sales figures come.
export function minorToDecimal(minor: number): string {
    const text = String(Math.abs(minor)).padStart(3, '0');
    return `${minor < 0 ? '-' : ''}${text.slice(0, -2)}.${text.slice(-2)}`;
}
