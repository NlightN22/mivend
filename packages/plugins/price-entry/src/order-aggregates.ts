import { RequestContext } from '@vendure/core';

import { LookupMemo } from './lookup-memo';
import { VariantFacetsAndWeight } from './order-preload';

export interface FacetAggregates {
    weightByFacet: Map<string, number>;
    amountByFacet: Map<string, number>;
}

export interface VariantLookups {
    forVariant(
        ctx: RequestContext,
        variantId: string,
        priceTypeCode: string,
        memo?: LookupMemo,
    ): Promise<number | null>;
    getVariantFacetsAndWeight(
        ctx: RequestContext,
        variantId: string,
        memo?: LookupMemo,
    ): Promise<VariantFacetsAndWeight>;
}

export function facetKey(facetCode: string, valueCode: string): string {
    return `${facetCode}:${valueCode}`;
}

export async function buildAggregates(
    lookups: VariantLookups,
    ctx: RequestContext,
    priceTypeCode: string,
    lines: Array<{ variantId: string; quantity: number }>,
    memo?: LookupMemo,
): Promise<FacetAggregates> {
    const weightByFacet = new Map<string, number>();
    const amountByFacet = new Map<string, number>();
    for (const line of lines) {
        const [{ facetValues, weight }, price] = await Promise.all([
            lookups.getVariantFacetsAndWeight(ctx, line.variantId, memo),
            lookups.forVariant(ctx, line.variantId, priceTypeCode, memo),
        ]);
        for (const fv of facetValues) {
            const key = facetKey(fv.facetCode, fv.valueCode);
            weightByFacet.set(key, (weightByFacet.get(key) ?? 0) + weight * line.quantity);
            amountByFacet.set(key, (amountByFacet.get(key) ?? 0) + (price ?? 0) * line.quantity);
        }
    }
    return { weightByFacet, amountByFacet };
}
