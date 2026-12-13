// The one floor rule: purchase price x multiplier, rounded up to a whole minor unit.
// The 6-digit trim absorbs binary noise (100 x 1.1 is 110.00000000000001, not 111).
export function floorFromPurchase(purchasePrice: number, multiplier: number): number {
    return Math.ceil(Number((purchasePrice * multiplier).toFixed(6)));
}

export interface PricedLine {
    listPriceIncludesTax: boolean;
    proratedUnitPrice: number;
    proratedUnitPriceWithTax: number;
}

// Order-dependent discounts are promotion adjustments, so the price a customer pays is the prorated one.
export function lineUnitPrice(line: PricedLine): number {
    return line.listPriceIncludesTax ? line.proratedUnitPriceWithTax : line.proratedUnitPrice;
}

export type FloorStatus = 'ok' | 'below-floor' | 'no-floor';

// A line at or above the floor is fine; a line under it, or without any floor, is fine only at or above the price an approved below-floor grant allows for it.
export function floorStatus(
    floorPrice: number | null,
    unitPrice: number,
    grantPrice: number | undefined,
): FloorStatus {
    if (floorPrice !== null && unitPrice >= floorPrice) return 'ok';
    if (grantPrice !== undefined && unitPrice >= grantPrice) return 'ok';
    return floorPrice === null ? 'no-floor' : 'below-floor';
}
