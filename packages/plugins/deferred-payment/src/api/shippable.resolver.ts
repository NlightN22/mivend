import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Order, Permission, RequestContext } from '@vendure/core';

import { OrderShippableAmountService } from '../order-shippable-amount.service';

@Resolver('Order')
export class OrderShippableAdminResolver {
    constructor(private readonly shippable: OrderShippableAmountService) {}

    @ResolveField()
    @Allow(Permission.ReadOrder)
    shippableAmount(@Ctx() ctx: RequestContext, @Parent() order: Order): Promise<number> {
        return this.shippable.forDisplay(ctx, order);
    }
}

@Resolver('Order')
export class OrderShippableShopResolver {
    constructor(private readonly shippable: OrderShippableAmountService) {}

    // A field of Order, reachable only through an order the customer may read. Costs reads per order: never select it in a list.
    @ResolveField()
    shippableAmount(@Ctx() ctx: RequestContext, @Parent() order: Order): Promise<number> {
        return this.shippable.forDisplay(ctx, order);
    }
}
