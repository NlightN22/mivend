export interface StockSnapshot {
    // Free quantity per variant and branch warehouse location.
    free: Map<string, Map<string, number>>;
    // What the order's own lines hold (soft or reserved).
    held: Map<string, number>;
    reserved: boolean;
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
    return lines.map(line => {
        const own = line.lineId === null ? 0 : (snapshot.held.get(line.lineId) ?? 0);
        if (snapshot.reserved) return Math.min(line.quantity, own);
        let best = { key: '', free: 0 };
        for (const [locationId, free] of snapshot.free.get(line.variantId) ?? []) {
            const key = `${line.variantId}:${locationId}`;
            const left = free - (taken.get(key) ?? 0);
            if (left > best.free) best = { key, free: left };
        }
        const take = Math.min(Math.max(0, line.quantity - own), best.free);
        if (take > 0) taken.set(best.key, (taken.get(best.key) ?? 0) + take);
        return Math.min(line.quantity, own + take);
    });
}
