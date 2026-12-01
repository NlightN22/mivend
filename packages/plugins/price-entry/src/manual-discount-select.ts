import type { LineDiscount } from './line-discount.service';

export interface ManualDiscountFact {
    lineId: string;
    productErpId: string;
    reference: number;
    effective: number;
    setterErpId: string | null;
}

// Judged lines: a manual price deeper than the automatic one, with a real discount from a positive reference.
export function selectManualDiscounts(
    discounts: LineDiscount[],
    judged: ReadonlySet<string>,
    setters: ReadonlyMap<string, string | null>,
): ManualDiscountFact[] {
    return discounts
        .filter(
            d =>
                d.manual &&
                judged.has(d.lineId) &&
                d.reference > 0 &&
                d.effective < d.reference &&
                d.percent !== null &&
                d.percent > 0,
        )
        .map(d => ({
            lineId: d.lineId,
            productErpId: d.productErpId,
            reference: d.reference,
            effective: d.effective,
            setterErpId: setters.get(d.lineId) ?? null,
        }));
}
