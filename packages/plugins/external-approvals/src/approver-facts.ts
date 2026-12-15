export const MAX_FACT_IDS = 500;
export const MAX_SCOPE_SIZE = 1_000_000;

// The contract takes up to 500 ids; the first 500 by id keep the body stable between sends.
export function cappedIds(ids: Iterable<string>): string[] {
    return [...new Set(ids)].sort().slice(0, MAX_FACT_IDS);
}

export const clampScopeSize = (size: number): number =>
    Math.min(MAX_SCOPE_SIZE, Math.max(0, Math.trunc(size)));

// A decimal amount such as "123.45" in whole minor units, without floats; a malformed amount is unknown.
export function minorUnitsOf(decimal: string): number | null {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(decimal);
    if (!match) return null;
    const value = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
    return Number.isSafeInteger(value) ? (match[1] ? -value : value) : null;
}
