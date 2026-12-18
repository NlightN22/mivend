import { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, KEYSET_CEILING } from 'shared';

// Per line, the price before commercial rules in the stored decision. A manual row only counts when the line
// has no automatic one: its base is whatever the reference was when the price was edited.
export async function decisionBasePrices(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<Map<string, number>> {
    const rows = await ctxQueryBounded<{ lineId: string; basePrice: number }>(
        connection,
        ctx,
        `SELECT DISTINCT ON ("orderLineId") "orderLineId"::text AS "lineId", "basePrice"
           FROM price_decision_trace WHERE "orderId" = $1
          ORDER BY "orderLineId", (kind = 'manual'), "confirmationNo" DESC`,
        [orderId],
        KEYSET_CEILING,
    );
    return new Map(rows.map(r => [r.lineId, Number(r.basePrice)]));
}
