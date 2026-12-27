import { Args, Query, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, Permission, RequestContext, UserInputError } from '@vendure/core';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';

import { ApprovalCauseReevaluationService } from './approval-cause-reevaluation.service';
import type { RemainingCause } from './approval-cause-reevaluation.service';

@Resolver()
export class ApprovalCausesResolver {
    constructor(
        private readonly visibility: OrderVisibilityService,
        private readonly causes: ApprovalCauseReevaluationService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    async orderApprovalCauses(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<RemainingCause[]> {
        const qb = await this.visibility.buildReadableOrdersQuery(ctx);
        const order = await qb
            .andWhere(`${qb.alias}.id = :orderId`, { orderId: args.orderId })
            .getOne();
        if (!order) throw new UserInputError('Order not found');
        return this.causes.remainingCauses(ctx, Number(order.id));
    }
}
