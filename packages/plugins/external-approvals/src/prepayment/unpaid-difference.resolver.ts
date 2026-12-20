import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, Order, RequestContext } from '@vendure/core';
import gql from 'graphql-tag';

import { OrderPaymentGuardService } from '../order-payment-guard.service';

export const unpaidDifferenceSchema = gql`
    extend type Order {
        "What a paid order waiting for payment before its ERP send still lacks; null when it does not wait"
        unpaidDifference: Money
    }
`;

@Resolver('Order')
export class UnpaidDifferenceResolver {
    constructor(private guard: OrderPaymentGuardService) {}

    @ResolveField()
    unpaidDifference(@Ctx() ctx: RequestContext, @Parent() order: Order): Promise<number | null> {
        return this.guard.unpaidDifference(ctx, order.id);
    }
}
