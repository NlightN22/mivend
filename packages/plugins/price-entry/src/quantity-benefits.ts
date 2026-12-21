import type { DiscountRule } from './discount-rule.entity';
import { priceAfterBestPercent } from './price-after-percent';
import { partsOfDocument } from './quantity-rules';

// What the order holds of each product (secured quantities) and the line being priced.
export interface QuantityContext {
    productErpId: string;
    lineQuantity: number;
    quantities: Map<string, number>;
}

export interface QuantityMiss {
    have: number;
    need: number;
}

// Whether the rule is about this product's line at all (a gift rule names its gift, a bundle part its own product).
export function concernsLine(rule: DiscountRule, ctx: QuantityContext): boolean {
    return rule.benefitType === 'gift'
        ? rule.giftProductErpId === ctx.productErpId
        : rule.triggerProductErpId === ctx.productErpId;
}

// Null when the trigger (every part of a bundle) is reached, else the first quantity that is not.
export function quantityMiss(
    rule: DiscountRule,
    all: DiscountRule[],
    ctx: QuantityContext,
): QuantityMiss | null {
    const needed =
        rule.benefitType === 'gift'
            ? [rule]
            : partsOfDocument(
                  all.filter(r => r.benefitType === 'bundle'),
                  rule.erpId,
              );
    for (const r of needed) {
        const have = ctx.quantities.get(r.triggerProductErpId ?? '') ?? 0;
        const need = r.triggerQuantity ?? 0;
        if (have < need) return { have, need };
    }
    return null;
}

// Null when the rule gives nothing on this line. `discounted` is the price after the decided percent.
export function quantityUnitPrice(
    rule: DiscountRule,
    ctx: QuantityContext,
    basePrice: number,
    discounted: number,
): number | null {
    if (rule.benefitType === 'bundle')
        return priceAfterBestPercent(basePrice, [rule.percent]).customerPrice;
    const secured = ctx.quantities.get(rule.giftProductErpId ?? '') ?? 0;
    const free = Math.min(rule.giftQuantity ?? 0, secured, ctx.lineQuantity);
    if (free < 1 || ctx.lineQuantity < 1) return null;
    return Math.ceil((discounted * (ctx.lineQuantity - free)) / ctx.lineQuantity);
}
