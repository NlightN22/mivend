import { discountPercent } from './discount-percent';
import type { LineDiscount } from './line-discount.service';

export interface ManualDiscountFact {
    lineId: string;
    productErpId: string;
    reference: number;
    effective: number;
    setterErpId: string | null;
}

// Judged lines: a manual price deeper than the automatic one, with a real discount from a positive limit
// reference: a rule discount never counts against the manager's own limit.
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
                (discountPercent(d.limitReference, d.effective) ?? 0) > 0,
        )
        .map(d => ({
            lineId: d.lineId,
            productErpId: d.productErpId,
            reference: d.limitReference,
            effective: d.effective,
            setterErpId: setters.get(d.lineId) ?? null,
        }));
}
