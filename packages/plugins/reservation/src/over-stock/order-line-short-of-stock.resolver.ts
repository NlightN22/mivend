import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, ID, RequestContext, TransactionalConnection } from '@vendure/core';
import DataLoader from 'dataloader';
import { ctxQuery } from 'shared';

import { ORDER_WAREHOUSE_STOCK } from '../order-warehouse-stock.check';
import { StockLevelService } from '../stock-level.service';

interface LineRow {
    id: number;
    variantId: number;
    quantity: number;
    placed: boolean;
    flagged: boolean;
}

// The customer sees only the fact, never a stock figure: a cart is judged now, a placed order by its stored finding.
@Resolver('OrderLine')
export class OrderLineShortOfStockResolver {
    private loaders = new WeakMap<RequestContext, DataLoader<string, boolean>>();

    constructor(
        private connection: TransactionalConnection,
        private stock: StockLevelService,
    ) {}

    @ResolveField()
    shortOfStock(@Ctx() ctx: RequestContext, @Parent() line: { id: ID }): Promise<boolean> {
        let loader = this.loaders.get(ctx);
        if (!loader) {
            loader = new DataLoader(ids => this.load(ctx, ids));
            this.loaders.set(ctx, loader);
        }
        return loader.load(String(line.id));
    }

    private async load(ctx: RequestContext, ids: readonly string[]): Promise<boolean[]> {
        const rows = await ctxQuery<LineRow[]>(
            this.connection,
            ctx,
            `SELECT ol.id, ol."productVariantId" AS "variantId", ol.quantity,
                    o.state NOT IN ('Created', 'Draft', 'AddingItems', 'ArrangingPayment') AS placed,
                    EXISTS (SELECT 1 FROM check_result r WHERE r."subjectType" = 'order'
                              AND r."subjectId" = o.id::text AND r."lineRef" = ol.id::text
                              AND r."checkCode" = $2) AS flagged
               FROM order_line ol INNER JOIN "order" o ON o.id = ol."orderId"
              WHERE ol.id = ANY($1::int[])`,
            [ids.map(Number), ORDER_WAREHOUSE_STOCK],
        );
        const carts = rows.filter(r => !r.placed);
        const free = carts.length
            ? (
                  await this.stock.getViewerReservable(
                      ctx,
                      carts.map(r => String(r.variantId)),
                  )
              ).free
            : new Map<string, number>();
        const short = new Map(
            rows.map(r => [
                String(r.id),
                r.placed ? r.flagged : (free.get(String(r.variantId)) ?? 0) < r.quantity,
            ]),
        );
        return ids.map(id => short.get(id) ?? false);
    }
}
