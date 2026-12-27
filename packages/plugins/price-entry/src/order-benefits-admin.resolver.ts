import { Args, Query, Resolver } from '@nestjs/graphql';
import { Permission } from '@vendure/common/lib/generated-types';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, EntityNotFoundError, RequestContext } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import type { OrderBenefits } from './applied-benefits';
import { CartBenefitsService } from './cart-benefits.service';

@Resolver()
export class OrderBenefitsAdminResolver {
    constructor(
        private benefits: CartBenefitsService,
        private orderVisibility: OrderVisibilityService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    async orderBenefits(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<OrderBenefits> {
        if (
            !(await this.orderVisibility.readableIds(ctx, [args.orderId])).has(String(args.orderId))
        ) {
            throw new EntityNotFoundError('Order', args.orderId);
        }
        return this.benefits.forStaffOrder(ctx, args.orderId);
    }
}
