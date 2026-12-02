import { Args, Mutation, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { gql } from 'graphql-tag';

import { ApprovalResendService } from './approval-resend.service';

export const approvalResendSchema = gql`
    extend type Mutation {
        "Staff action: resends the failed approval request of an order as the next version; needs ConfirmOrder. False when nothing failed."
        resendOrderApprovalRequest(orderId: ID!): Boolean!
    }
`;

@Resolver()
export class ApprovalResendResolver {
    constructor(private readonly resendService: ApprovalResendService) {}

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ConfirmOrder.Permission)
    resendOrderApprovalRequest(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<boolean> {
        return this.resendService.resend(ctx, args.orderId);
    }
}
