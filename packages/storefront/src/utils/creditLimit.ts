export const DEFAULT_CREDIT_WARNING_PERCENT = 80;

export type CreditLevel = 'exceeded' | 'near' | null;

// Yellow from the configured share of the limit, red only above the limit (docs/payments.md).
export function creditLevel(
    used: number,
    limit: number | null,
    warningPercent: number,
): CreditLevel {
    if (!limit || limit <= 0) return null;
    if (used > limit) return 'exceeded';
    return used * 100 >= limit * warningPercent ? 'near' : null;
}

export function usedPercent(used: number, limit: number): number {
    if (limit <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
}
