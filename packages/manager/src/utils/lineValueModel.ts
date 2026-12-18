// Unit price and discount percent are two views of one value, measured from the server's reference price,
// scaled to the tax terms of the shown price. Without the server's prices the line's own price is the reference.
export function referencePrice(
    effectiveMinor: number,
    server: { referencePrice: number; unitPrice: number } | null,
    listMinor: number,
): number {
    if (!server || server.unitPrice <= 0) return listMinor;
    return Math.round((effectiveMinor * server.referencePrice) / server.unitPrice);
}

export function priceFromPercent(referenceMinor: number, percentText: string): string | null {
    const percent = Number(percentText);
    if (percentText.trim() === '' || Number.isNaN(percent) || referenceMinor <= 0) return null;
    return (Math.round(referenceMinor * (1 - percent / 100)) / 100).toFixed(2);
}

export function percentFromPrice(referenceMinor: number, priceText: string): string | null {
    const price = Number(priceText);
    if (priceText.trim() === '' || Number.isNaN(price) || referenceMinor <= 0) return null;
    const percent = Math.round(
        ((referenceMinor - Math.round(price * 100)) / referenceMinor) * 10000,
    );
    return String(percent / 100);
}
