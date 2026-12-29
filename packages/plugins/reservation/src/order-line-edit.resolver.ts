import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, Permission, RequestContext, Transaction } from '@vendure/core';

import { OrderLineAddService } from './order-line-add.service';
import { OrderLineQuote, OrderLineQuoteService } from './order-line-quote.service';
import { OrderReadService } from './order-read.service';
import { OrderLineEditService } from './order-line-edit.service';
import { OrderLineShortfallRow, OrderLineShortfallService } from './order-line-shortfall.service';
import type { LineAvailability } from './order-line-availability.port';

@Resolver()
export class OrderLineEditResolver {
    constructor(
        private orderRead: OrderReadService,
        private edits: OrderLineEditService,
        private adds: OrderLineAddService,
        private shortfalls: OrderLineShortfallService,
        private quotes: OrderLineQuoteService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    async orderLineAvailability(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<(Omit<LineAvailability, 'lineId'> & { orderLineId: string })[]> {
        const rows = await this.orderRead.availability(ctx, args.orderId);
        return rows.map(({ lineId, ...rest }) => ({ orderLineId: lineId, ...rest }));
    }

    @Query()
    @Allow(Permission.UpdateOrder)
    orderLineQuote(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; sku: string; quantity?: number | null },
    ): Promise<OrderLineQuote> {
        return this.quotes.quote(ctx, args.orderId, args.sku, args.quantity ?? 1);
    }

    @Query()
    @Allow(Permission.ReadOrder)
    orderLineShortfalls(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<OrderLineShortfallRow[]> {
        return this.shortfalls.forOrder(ctx, args.orderId);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async changeOrderLineQuantity(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; orderLineId: ID; quantity: number },
    ): Promise<boolean> {
        await this.edits.setQuantity(ctx, args.orderId, args.orderLineId, args.quantity);
        return true;
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async removeOrderLine(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; orderLineId: ID },
    ): Promise<boolean> {
        await this.edits.removeLine(ctx, args.orderId, args.orderLineId);
        return true;
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async addOrderLineBySku(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; sku: string; quantity: number },
    ): Promise<boolean> {
        await this.adds.addBySku(ctx, args.orderId, args.sku, args.quantity);
        return true;
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async splitOrderLinesByStock(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<{ requested: number; kept: number; shortfall: number; orderLineId: string }[]> {
        const outcomes = await this.edits.splitByStock(ctx, args.orderId);
        return outcomes.map(({ lineId, ...rest }) => ({ orderLineId: lineId, ...rest }));
    }
}
