import { Args, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import { GrantedDiscountReadService } from './granted-discount-read.service';
import type { GrantedDiscountShipment } from './granted-discount-shipments';

@Resolver()
export class GrantedDiscountShopResolver {
    constructor(private readonly facts: GrantedDiscountReadService) {}

    @Query()
    @Allow(Permission.Owner)
    grantedDiscountsForOrder(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<GrantedDiscountShipment[]> {
        return this.facts.forOrder(ctx, args.orderId);
    }
}
