import type { RequestContext } from '@vendure/core';

import { benefitUnitPrice } from './discount-benefit';
import type { DiscountRule } from './discount-rule.entity';
import type { DiscountRuleService, VariantFacetValue } from './discount-rule.service';
import { ladderCandidate } from './ladder-trace';
import type { LookupMemo } from './lookup-memo';
import { priceAfterBestPercent } from './price-after-percent';
import type { PriceTraceCollector } from './price-trace';
import type { ResolvedPrice } from './price-resolution.service';

export interface BenefitPricing {
    basePrice: number;
    // Every percent source; the largest one gives the price before any price benefit.
    percents: Array<number | null>;
    priceTypeCode: string;
    productId: string;
    facetValues: VariantFacetValue[];
    counterpartyId: string | null;
}

// A final discount or a fixed price replaces the price only when it is strictly lower: it never raises a price.
export async function priceWithBenefits(
    ctx: RequestContext,
    ruleService: DiscountRuleService,
    listPrice: (priceTypeCode: string) => Promise<number | null>,
    pricing: BenefitPricing,
    memo?: LookupMemo,
    trace?: PriceTraceCollector,
): Promise<ResolvedPrice> {
    const { basePrice, percents } = pricing;
    const rules = await ruleService.getPriceBenefits(
        ctx,
        pricing.priceTypeCode,
        pricing.productId,
        pricing.facetValues,
        new Date(),
        pricing.counterpartyId,
        memo,
        trace,
    );
    let result = priceAfterBestPercent(basePrice, percents);
    const found = percents.filter((p): p is number => p !== null);
    const bestPercent = found.length ? Math.max(...found) : null;
    const byPercent = result.customerPrice ?? basePrice;
    for (const rule of rules) {
        const list =
            rule.benefitType === 'final-discount' && rule.priceTypeCode
                ? await listPrice(rule.priceTypeCode)
                : null;
        const unit = benefitUnitPrice(rule, list, ctx.currencyCode);
        if (unit === null) continue;
        if (trace) traceBenefit(trace, rule, basePrice, unit, unit < byPercent, bestPercent);
        if (unit < (result.customerPrice ?? basePrice)) {
            result = { customerPrice: unit, compareAtPrice: unit < basePrice ? basePrice : null };
        }
    }
    return result;
}

// The trace ranks sources by percent, so a benefit is shown as what it takes off the customer's own base price.
function traceBenefit(
    trace: PriceTraceCollector,
    rule: DiscountRule,
    basePrice: number,
    unit: number,
    wins: boolean,
    bestPercent: number | null,
): void {
    const effective = basePrice > 0 ? ((basePrice - unit) * 100) / basePrice : 0;
    const applicable = wins || bestPercent !== null;
    const percent = wins || bestPercent === null ? effective : Math.min(effective, bestPercent);
    trace.add({
        ...ladderCandidate(rule, 'grant', applicable, applicable ? '' : 'higher-price'),
        percent: Math.round(percent * 1e6) / 1e6,
    });
}
