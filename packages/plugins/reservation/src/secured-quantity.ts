export interface StockSnapshot {
    // Free quantity per variant and branch warehouse location.
    free: Map<string, Map<string, number>>;
    // What the order's own lines hold (soft or reserved).
    held: Map<string, number>;
    reserved: boolean;
    // Organization stock limit per order line, as the line availability applies it.
    caps: Map<string, { pool: string; units: number }>;
}

export interface DemandLine {
    lineId: string | null;
    variantId: string;
    quantity: number;
}

// Per line, min(ordered, secured) (docs/pricing.md "Qualifying quantity"). Free stock is consumed in line
// order from one location per line, as reservation allocates it.
export function secureLines(snapshot: StockSnapshot, lines: DemandLine[]): number[] {
    const taken = new Map<string, number>();
    const used = new Map<string, number>();
    return lines.map(line => {
        const own = line.lineId === null ? 0 : (snapshot.held.get(line.lineId) ?? 0);
        if (snapshot.reserved) return Math.min(line.quantity, own);
        let best = { key: '', free: 0 };
        for (const [locationId, free] of snapshot.free.get(line.variantId) ?? []) {
            const key = `${line.variantId}:${locationId}`;
            const left = free - (taken.get(key) ?? 0);
            if (left > best.free) best = { key, free: left };
        }
        const cap = line.lineId === null ? undefined : snapshot.caps.get(line.lineId);
        const capped = cap ? cap.units - (used.get(cap.pool) ?? 0) : Infinity;
        const secured = Math.max(0, Math.min(line.quantity, own + best.free, capped));
        if (cap) used.set(cap.pool, (used.get(cap.pool) ?? 0) + secured);
        if (secured > own) taken.set(best.key, (taken.get(best.key) ?? 0) + secured - own);
        return secured;
    });
}
