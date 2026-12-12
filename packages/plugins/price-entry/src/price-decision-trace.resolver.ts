import { Args, Query, Resolver } from '@nestjs/graphql';
import { Permission } from '@vendure/common/lib/generated-types';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, EntityNotFoundError, RequestContext } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import { PriceDecisionTraceService } from './price-decision-trace.service';
import type { PriceDecisionTrace } from './price-decision-trace.entity';

export interface OrderLineDecisionTraceRow extends Omit<
    PriceDecisionTrace,
    'id' | 'orderLineId' | 'assignUuid'
> {
    orderLineId: string;
    lineAmount: number;
    confirmedAt: Date;
}

@Resolver()
export class PriceDecisionTraceResolver {
    constructor(
        private traces: PriceDecisionTraceService,
        private orderVisibility: OrderVisibilityService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    async orderLineDecisionTrace(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<OrderLineDecisionTraceRow[]> {
        if (
            !(await this.orderVisibility.visibleIds(ctx, [args.orderId])).has(String(args.orderId))
        ) {
            throw new EntityNotFoundError('Order', args.orderId);
        }
        const rows = await this.traces.forOrder(ctx, args.orderId);
        return rows.map(row => ({
            ...row,
            orderLineId: String(row.orderLineId),
            lineAmount: row.unitAmount * row.quantity,
            confirmedAt: row.createdAt,
        }));
    }
}
