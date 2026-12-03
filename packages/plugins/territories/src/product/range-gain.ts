export interface SlicePair {
    counterpartyId: number;
    productId: number;
    validFrom: string;
    validTo: string | null;
}

export interface RangeGain {
    from: string;
    pairs: number;
    counterpartyIds: number[];
    productIds: number[];
}

const covers = (old: SlicePair, fresh: SlicePair): boolean =>
    old.validFrom <= fresh.validFrom &&
    (old.validTo === null || (fresh.validTo !== null && old.validTo >= fresh.validTo));

// The new slices the stored ones did not already hold: what a product territory takes over from a primary one.
export function gainedPairs(
    stored: readonly SlicePair[],
    fresh: readonly SlicePair[],
): RangeGain | null {
    const byPair = new Map<string, SlicePair[]>();
    for (const row of stored) {
        const key = `${row.counterpartyId}:${row.productId}`;
        byPair.set(key, [...(byPair.get(key) ?? []), row]);
    }
    const gained = fresh.filter(
        row =>
            !(byPair.get(`${row.counterpartyId}:${row.productId}`) ?? []).some(old =>
                covers(old, row),
            ),
    );
    if (gained.length === 0) return null;
    return {
        from: gained.reduce(
            (min, row) => (row.validFrom < min ? row.validFrom : min),
            gained[0].validFrom,
        ),
        pairs: gained.length,
        counterpartyIds: [...new Set(gained.map(row => row.counterpartyId))],
        productIds: [...new Set(gained.map(row => row.productId))],
    };
}
