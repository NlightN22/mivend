import { Args, Query, Resolver } from '@nestjs/graphql';
import { Permission } from '@vendure/common/lib/generated-types';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, EntityNotFoundError, RequestContext } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import { PriceDecisionTraceReadService } from './price-decision-trace-read.service';
import type { PriceDecisionTrace } from './price-decision-trace.entity';

export interface OrderLineDecisionTraceRow extends Omit<
    PriceDecisionTrace,
    'id' | 'orderLineId' | 'assignUuid' | 'orderHash'
> {
    orderLineId: string;
    lineAmount: number;
    confirmedAt: Date;
    captureMismatch: boolean;
    isCurrentSet: boolean;
    matchesCurrentPrice: boolean;
    setMatchesCurrentPrices: boolean;
}

@Resolver()
export class PriceDecisionTraceResolver {
    constructor(
        private traces: PriceDecisionTraceReadService,
        private orderVisibility: OrderVisibilityService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    async orderLineDecisionTrace(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; allSets?: boolean },
    ): Promise<OrderLineDecisionTraceRow[]> {
        if (
            !(await this.orderVisibility.readableIds(ctx, [args.orderId])).has(String(args.orderId))
        ) {
            throw new EntityNotFoundError('Order', args.orderId);
        }
        const views = await this.traces.forOrder(ctx, args.orderId, args.allSets ?? false);
        return views.map(({ row, ...flags }) => ({
            ...row,
            ...flags,
            orderLineId: String(row.orderLineId),
            lineAmount: row.unitAmount * row.quantity,
            confirmedAt: row.createdAt,
            captureMismatch: row.unitPrice !== row.storedUnitPrice,
        }));
    }
}
