import type { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export const allocationKey = (variantId: unknown, locationId: unknown): string =>
    `${String(variantId)}:${String(locationId)}`;

// Net core allocation of one order's lines per variant and location. It is the order's own claim, so free
// stock computed for that order adds it back (docs/order-flow.md "Ordering above stock").
export async function ownAllocations(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderLineIds: ID[],
): Promise<Map<string, number>> {
    if (orderLineIds.length === 0) return new Map();
    // SALE rows store a negative quantity, RELEASE rows a positive one.
    const rows = await ctxQuery<Array<{ variantId: string; locationId: string; net: string }>>(
        connection,
        ctx,
        `SELECT "productVariantId" AS "variantId", "stockLocationId" AS "locationId",
                SUM(CASE WHEN type = 'RELEASE' THEN -quantity ELSE quantity END) AS net
           FROM stock_movement
          WHERE "orderLineId" = ANY($1) AND type IN ('ALLOCATION', 'RELEASE', 'SALE')
          GROUP BY "productVariantId", "stockLocationId" LIMIT 10000`,
        [orderLineIds],
    );
    return new Map(
        rows.map(r => [allocationKey(r.variantId, r.locationId), Math.max(0, Number(r.net))]),
    );
}
