import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, Permission, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PrepaymentApprovalService } from './prepayment-approval.service';
import type { PrepaymentApprovalView } from './prepayment-approval.service';

@Resolver()
export class PrepaymentApprovalResolver {
    constructor(private readonly approval: PrepaymentApprovalService) {}

    @Query()
    @Allow(Permission.ReadOrder)
    orderPrepaymentApproval(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<PrepaymentApprovalView> {
        return this.approval.view(ctx, args.orderId);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ConfirmOrder.Permission)
    requestOrderPrepaymentApproval(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<PrepaymentApprovalView> {
        return this.approval.request(ctx, args.orderId);
    }
}
