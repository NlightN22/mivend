import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, Order, RequestContext } from '@vendure/core';

import { OrderWaitTermsService } from './order-wait-terms.service';
import type { OrderWaitTerms } from './order-wait-terms';

@Resolver('Order')
export class OrderWaitTermsResolver {
    constructor(private service: OrderWaitTermsService) {}

    @ResolveField()
    waitTerms(@Ctx() ctx: RequestContext, @Parent() order: Order): Promise<OrderWaitTerms> {
        return this.service.termsOf(ctx, order);
    }
}
