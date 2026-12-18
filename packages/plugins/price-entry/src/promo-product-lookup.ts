import { ProductVariant, RequestContext, TransactionalConnection } from '@vendure/core';

import { LookupMemo, memoized } from './lookup-memo';

// Separate from PriceResolutionService to respect AGENTS.md file size limits;
// the erpId lookup is unrelated to its facet/weight/amount aggregation.

export async function getProductErpId(
    connection: TransactionalConnection,
    ctx: RequestContext,
    variantId: string,
    memo?: LookupMemo,
): Promise<string> {
    return memoized(memo, `erp:${variantId}`, async () => {
        const variant = await connection.getRepository(ctx, ProductVariant).findOne({
            where: { id: variantId },
            relations: ['product'],
        });
        return variant?.product?.customFields?.externalId ?? '';
    });
}

// triggerQuantity counts the qualifying quantity across the whole order, not just the line being priced.
export async function buildProductErpQuantities(
    connection: TransactionalConnection,
    ctx: RequestContext,
    lines: Array<{ variantId: string; quantity: number }>,
    memo?: LookupMemo,
): Promise<Map<string, number>> {
    const quantities = new Map<string, number>();
    for (const line of lines) {
        const erpId = await getProductErpId(connection, ctx, line.variantId, memo);
        if (!erpId) continue;
        quantities.set(erpId, (quantities.get(erpId) ?? 0) + line.quantity);
    }
    return quantities;
}
