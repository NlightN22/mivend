export interface FloorBreakdown {
    purchasePart: number;
    maxRebateReserve: number;
    rebateRefs: Array<{ number: string; ratePercent: number }>;
}

export interface AppliedDiscount {
    kind: string;
    percent: number;
    number: string | null;
}

const KIND_CODES: Record<string, string> = {
    setup: 'special-terms',
    promo: 'promo',
    ladder: 'ladder',
    grant: 'grant',
    manual: 'manual',
};

// Whole minor units, unlike floorPrice which leaves in currency units; the rebate reserve is not in this tree yet, so it is zero.
export function floorBreakdownOf(floorPrice: number): FloorBreakdown {
    return { purchasePart: floorPrice, maxRebateReserve: 0, rebateRefs: [] };
}

// A stable code of the winning rule kind, never a display name; markups and list prices are not discounts.
export function appliedDiscountsOf(
    rows: Array<{ kind: string; percent: number | null }>,
): AppliedDiscount[] {
    return rows.flatMap(r => {
        const kind = KIND_CODES[r.kind];
        return kind && (r.percent ?? 0) > 0
            ? [{ kind, percent: r.percent as number, number: null }]
            : [];
    });
}
