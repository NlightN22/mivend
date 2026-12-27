import { Args, Query, Resolver } from '@nestjs/graphql';
import { Permission } from '@vendure/common/lib/generated-types';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, EntityNotFoundError, RequestContext } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import {
    OrderLineLadderTraceService,
    type LadderTraceLine,
} from './order-line-ladder-trace.service';

@Resolver()
export class OrderLineLadderTraceResolver {
    constructor(
        private readonly trace: OrderLineLadderTraceService,
        private readonly orderVisibility: OrderVisibilityService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    async orderLineLadderTrace(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<LadderTraceLine[]> {
        if (
            !(await this.orderVisibility.readableIds(ctx, [args.orderId])).has(String(args.orderId))
        ) {
            throw new EntityNotFoundError('Order', args.orderId);
        }
        return this.trace.forOrder(ctx, args.orderId);
    }
}
