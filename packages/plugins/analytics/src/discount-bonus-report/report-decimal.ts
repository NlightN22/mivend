const toUnits = (amount: string): bigint => BigInt(amount.replace('.', '') || '0');

function fromUnits(units: bigint): string {
    const negative = units < 0n;
    const digits = (negative ? -units : units).toString().padStart(3, '0');
    return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export const addMoney = (a: string, b: string): string => fromUnits(toUnits(a) + toUnits(b));

// Percent of the revenue, rounded half up to two digits; null when there is no positive revenue to share.
export function percentOf(part: string, revenue: string): string | null {
    const base = toUnits(revenue);
    if (base <= 0n) return null;
    const scaled = toUnits(part) * 10000n;
    const rounded = (scaled * 2n + (scaled < 0n ? -base : base)) / (base * 2n);
    return fromUnits(rounded);
}
