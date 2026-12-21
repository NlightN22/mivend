import type { RequestContext } from '@vendure/core';
import type { PriceDecision, PriceRules } from '@mivend/plugin-commercial-policies';

import { benefitUnitPrice, isQuantityBenefit } from './discount-benefit';
import type { DiscountRule } from './discount-rule.entity';
import type { DiscountRuleService, VariantFacetValue } from './discount-rule.service';
import { ladderCandidate } from './ladder-trace';
import type { LookupMemo } from './lookup-memo';
import { priceAfterBestPercent } from './price-after-percent';
import { quantityUnitPrice, type QuantityContext } from './quantity-benefits';
import type { PriceTraceCollector } from './price-trace';
import type { ResolvedPrice } from './price-resolution.service';

export interface BenefitPricing {
    basePrice: number;
    // The percent the commercial policies chose among the percent sources; it gives the price before any benefit.
    decision: PriceDecision;
    rules: PriceRules;
    priceTypeCode: string;
    productId: string;
    facetValues: VariantFacetValue[];
    counterpartyId: string | null;
    // Set when the order's quantities are known; without it a gift or a bundle gives nothing.
    quantity?: QuantityContext;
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
    const { basePrice, decision, rules } = pricing;
    const benefits = await ruleService.getPriceBenefits(
        ctx,
        pricing.priceTypeCode,
        pricing.productId,
        pricing.facetValues,
        new Date(),
        pricing.counterpartyId,
        memo,
        trace,
        pricing.quantity,
    );
    let result = priceAfterBestPercent(basePrice, [decision.percent]);
    const bestPercent = decision.percent;
    const byPercent = result.customerPrice ?? basePrice;
    // Price benefits are the operative step: a step the priority policy puts above it is not undercut.
    const order = rules.priority?.order;
    const outranked =
        !!order && !!decision.step && order.indexOf(decision.step) < order.indexOf('operative');
    const cappedPrice = rules.cap
        ? priceAfterBestPercent(basePrice, [rules.cap.percent]).customerPrice
        : null;
    for (const rule of benefits) {
        const list =
            rule.benefitType === 'final-discount' && rule.priceTypeCode
                ? await listPrice(rule.priceTypeCode)
                : null;
        const unit =
            isQuantityBenefit(rule) && pricing.quantity
                ? quantityUnitPrice(rule, pricing.quantity, basePrice, byPercent)
                : benefitUnitPrice(rule, list, ctx.currencyCode);
        if (unit === null) continue;
        const wins = !outranked && unit < byPercent;
        const price = Math.max(unit, cappedPrice ?? unit);
        if (trace) {
            // Under a cap a cheaper benefit may change nothing, so it is judged by the price it would give.
            if (rules.stacking)
                traceReplacement(trace, rule, basePrice, unit, wins && price < byPercent);
            else traceBenefit(trace, rule, basePrice, unit, wins, bestPercent);
        }
        if (!outranked && price < (result.customerPrice ?? basePrice)) {
            result = { customerPrice: price, compareAtPrice: price < basePrice ? basePrice : null };
        }
    }
    return result;
}

const percentOff = (basePrice: number, unit: number): number =>
    Math.round((basePrice > 0 ? ((basePrice - unit) * 100) / basePrice : 0) * 1e6) / 1e6;

// Under stacking a price benefit competes by the resulting price alone and is never combined.
function traceReplacement(
    trace: PriceTraceCollector,
    rule: DiscountRule,
    basePrice: number,
    unit: number,
    wins: boolean,
): void {
    trace.add({
        ...ladderCandidate(rule, 'grant', wins, wins ? '' : 'higher-price'),
        percent: percentOff(basePrice, unit),
        replaces: true,
    });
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
