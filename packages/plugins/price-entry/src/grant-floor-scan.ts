import type { VariantFloorDetails } from './floor-price.service';
import { priceAfterBestPercent } from './price-after-percent';

export const MAX_FLOOR_LINES = 200;
export const MAX_BELOW_FLOOR_COUNTERPARTIES = 200;

export type GrantFloorReason = 'below-floor' | 'no-floor';

export interface GrantFloorLine {
    variantId: string;
    referencePrice: number;
    unitPrice: number;
    floorPrice: number | null;
    purchasePrice: number | null;
    rebateReserve?: number;
    rebateRefs?: VariantFloorDetails['rebateRefs'];
    reason: GrantFloorReason;
}

// The price a customer pays under a percent grant: the same rounding as the catalog resolution.
export function discountedPrice(referencePrice: number, percent: number): number {
    return Math.round(
        priceAfterBestPercent(referencePrice, [percent]).customerPrice ?? referencePrice,
    );
}

// A position is flagged when the discounted price falls under the floor, or when the position has no floor at all
// (no purchase price or no multiplier): an unknown floor is never read as safe. A position without a reference price is not priced by the grant.
export function classifyFloorLines(
    variantIds: readonly string[],
    references: ReadonlyMap<string, number>,
    details: ReadonlyMap<string, VariantFloorDetails>,
    percent: number,
    // A fixed price is known without a reference price, so it is judged at every position.
    fixedPrice: number | null = null,
): GrantFloorLine[] {
    const lines: GrantFloorLine[] = [];
    for (const variantId of variantIds) {
        const referencePrice = references.get(variantId) ?? fixedPrice;
        if (referencePrice === null) continue;
        const unitPrice = fixedPrice ?? discountedPrice(referencePrice, percent);
        const detail = details.get(variantId);
        const floorPrice = detail?.floorPrice ?? null;
        if (floorPrice !== null && unitPrice >= floorPrice) continue;
        lines.push({
            variantId,
            referencePrice,
            unitPrice,
            floorPrice,
            purchasePrice: detail?.purchasePrice ?? null,
            rebateReserve: detail?.rebateReserve ?? 0,
            rebateRefs: detail?.rebateRefs ?? [],
            reason: floorPrice === null ? 'no-floor' : 'below-floor',
        });
    }
    return lines;
}
