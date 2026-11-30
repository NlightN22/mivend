export interface ShippableLine {
    quantity: number;
    totalWithTax: number;
    available: number;
}

// One line's shippable part in kopecks: the line total scaled by the covered share, within [0, total].
export function shippableLineKopecks(line: ShippableLine): number {
    if (line.quantity <= 0 || line.totalWithTax <= 0) return 0;
    const covered = Math.min(line.quantity, Math.max(0, line.available));
    return Math.min(line.totalWithTax, Math.round((line.totalWithTax * covered) / line.quantity));
}

// Shipping is kept whole while anything ships, so a fully covered order equals its ordered total.
export function shippableOrderKopecks(lines: ShippableLine[], shippingWithTax: number): number {
    const linesKopecks = lines.reduce((sum, line) => sum + shippableLineKopecks(line), 0);
    return linesKopecks > 0 ? linesKopecks + Math.max(0, shippingWithTax) : 0;
}
