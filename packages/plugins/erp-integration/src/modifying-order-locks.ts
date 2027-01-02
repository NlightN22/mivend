import type { ID } from '@vendure/common/lib/shared-types';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withOrderCancelLocks } from 'shared';

// Core modifyOrder writes stock first and the order last and takes no mivend lock; this takes the documented
// order (proforma, reserve, order row, stock levels ascending) before its first stock write (docs/concurrency.md).
export async function lockModifyingOrder(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderLineId: ID,
): Promise<void> {
    const [line] = await ctxQuery<Array<{ orderId: number; state: string }>>(
        connection,
        ctx,
        `SELECT o.id AS "orderId", o.state FROM order_line ol
           INNER JOIN "order" o ON o.id = ol."orderId" WHERE ol.id = $1`,
        [orderLineId],
    );
    if (line?.state !== 'Modifying') return;
    await withOrderCancelLocks(connection, ctx, line.orderId, async txCtx => {
        await ctxQuery(connection, txCtx, `SELECT id FROM "order" WHERE id = $1 FOR UPDATE`, [
            line.orderId,
        ]);
        // unbounded-ok: the variants of one order, bounded by the order item limit
        await ctxQuery(
            connection,
            txCtx,
            `SELECT id FROM stock_level WHERE "productVariantId" IN
                 (SELECT "productVariantId" FROM order_line WHERE "orderId" = $1)
              ORDER BY id FOR UPDATE`,
            [line.orderId],
        );
    });
}
