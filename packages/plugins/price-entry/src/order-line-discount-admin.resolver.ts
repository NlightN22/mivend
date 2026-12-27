import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { EntityNotFoundError, Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import { LineDiscountService } from './line-discount.service';
import { OrderLineDiscountService } from './order-line-discount.service';

export interface OrderLineDiscountRow {
    orderLineId: string;
    discountPercent: number | null;
    referencePrice: number;
    unitPrice: number;
}

@Resolver()
export class OrderLineDiscountAdminResolver {
    constructor(
        private lineDiscounts: LineDiscountService,
        private lineDiscountEdits: OrderLineDiscountService,
        private orderVisibility: OrderVisibilityService,
    ) {}

    @Query()
    @Allow(CustomPermission.AdjustPriceWithinLimit.Permission)
    async orderLineDiscounts(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<OrderLineDiscountRow[]> {
        if (
            !(await this.orderVisibility.readableIds(ctx, [args.orderId])).has(String(args.orderId))
        ) {
            throw new EntityNotFoundError('Order', args.orderId);
        }
        const discounts = await this.lineDiscounts.forOrderId(ctx, args.orderId);
        return discounts.map(d => ({
            orderLineId: d.lineId,
            discountPercent: d.percent,
            referencePrice: d.reference,
            unitPrice: d.effective,
        }));
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.AdjustPriceWithinLimit.Permission)
    async reduceOrderLineDiscount(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { orderId: ID; orderLineId: ID; targetUnitPrice: number; justification?: string },
    ): Promise<boolean> {
        await this.lineDiscountEdits.reduce(
            ctx,
            args.orderId,
            args.orderLineId,
            args.targetUnitPrice,
            args.justification,
        );
        return true;
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.AdjustPriceWithinLimit.Permission)
    async revertOrderLineDiscount(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; orderLineId: ID },
    ): Promise<boolean> {
        await this.lineDiscountEdits.revert(ctx, args.orderId, args.orderLineId);
        return true;
    }
}
