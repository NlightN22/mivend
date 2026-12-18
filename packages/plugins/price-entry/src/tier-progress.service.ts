import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';

import { DiscountRuleService } from './discount-rule.service';
import { LookupMemo, memoized } from './lookup-memo';
import { FacetAggregates, buildAggregates, facetKey } from './order-aggregates';
import { PriceEntryService } from './price-entry.service';
import { OrderPricingContext, PriceResolutionService } from './price-resolution.service';

export interface TierProgressVM {
    facetName: string;
    metric: 'WEIGHT' | 'AMOUNT';
    current: number;
    ordered: number;
    missing: number | null;
    currentPercent: number | null;
    nextThreshold: number | null;
    nextPercent: number | null;
}

@Injectable()
export class TierProgressService {
    constructor(
        private priceEntryService: PriceEntryService,
        private discountRuleService: DiscountRuleService,
        private priceResolutionService: PriceResolutionService,
    ) {}

    // Uses the same aggregates resolve() computes for pricing, so progress matches the applied tier.
    async resolveTierProgress(
        ctx: RequestContext,
        variantId: string,
        orderContext: OrderPricingContext,
        memo?: LookupMemo,
    ): Promise<TierProgressVM | null> {
        const priceTypeCode = await memoized(memo, 'ptu', () =>
            this.priceEntryService.getPriceTypeCodeForUser(ctx),
        );
        if (!priceTypeCode) return null;

        const basePrice = await this.priceResolutionService.forVariant(
            ctx,
            variantId,
            priceTypeCode,
            memo,
        );
        if (basePrice === null) return null;

        const { facetValues } = await this.priceResolutionService.getVariantFacetsAndWeight(
            ctx,
            variantId,
            memo,
        );
        const tiers = await this.discountRuleService.getTiers(
            ctx,
            priceTypeCode,
            facetValues,
            new Date(),
            await this.priceResolutionService.counterpartyId(ctx, orderContext, memo),
            memo,
        );
        if (tiers.length === 0) return null;

        const lines = await this.priceResolutionService.qualifyingLines(
            ctx,
            orderContext,
            variantId,
            memo,
        );
        const [secured, ordered] = await Promise.all(
            [lines, lines.map(l => ({ ...l, quantity: l.ordered }))].map(counted =>
                buildAggregates(this.priceResolutionService, ctx, priceTypeCode, counted, memo),
            ),
        );

        // A ladder is always scoped to one facetCode+facetValueCode (see docs/pricing.md) —
        // all tiers here share the same facet, so the first one identifies it.
        const { facetCode, facetValueCode } = tiers[0];
        const metric: 'WEIGHT' | 'AMOUNT' = tiers[0].minWeightKg !== null ? 'WEIGHT' : 'AMOUNT';
        const facetValue = facetValues.find(
            fv => fv.facetCode === facetCode && fv.valueCode === facetValueCode,
        );
        if (!facetValue) return null;
        const key = facetKey(facetCode, facetValueCode);
        const valueIn = (totals: FacetAggregates): number =>
            (metric === 'WEIGHT' ? totals.weightByFacet : totals.amountByFacet).get(key) ?? 0;
        const current = valueIn(secured);

        // Another ladder on the same value may use the other metric; its rungs are not comparable.
        const rungs = tiers.filter(
            t =>
                t.facetCode === facetCode &&
                t.facetValueCode === facetValueCode &&
                (metric === 'WEIGHT' ? t.minWeightKg : t.minAmount) !== null,
        );
        const reached = rungs.filter(
            t => (metric === 'WEIGHT' ? t.minWeightKg : t.minAmount)! <= current,
        );
        const unreached = rungs.filter(
            t => (metric === 'WEIGHT' ? t.minWeightKg : t.minAmount)! > current,
        );
        const currentPercent = reached.length > 0 ? Math.max(...reached.map(t => t.percent)) : null;
        const next = unreached[0] ?? null;

        const nextThreshold = next
            ? (metric === 'WEIGHT' ? next.minWeightKg : next.minAmount)!
            : null;

        return {
            facetName: facetValue.name,
            metric,
            current,
            ordered: valueIn(ordered),
            missing: nextThreshold === null ? null : nextThreshold - current,
            currentPercent,
            nextThreshold,
            nextPercent: next ? next.percent : null,
        };
    }
}
