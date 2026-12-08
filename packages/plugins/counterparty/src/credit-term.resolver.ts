import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { ApprovalRequest, ApprovalStepDecision } from '@mivend/plugin-approval-workflow';

import {
    CreditTermService,
    CreditTermRequestInput,
    CreditTermRequestResult,
} from './credit-term.service';
import type { CreditTermExtensionView } from './credit-term.service';
import {
    CreditTermRequestListService,
    type CreditTermExtensionPage,
    type CreditTermListOptions,
} from './credit-term-request-list.service';

@Resolver()
export class CreditTermResolver {
    constructor(
        private creditTermService: CreditTermService,
        private listService: CreditTermRequestListService,
    ) {}

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestCreditTermApproval.Permission)
    async requestCreditTermExtension(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CreditTermRequestInput },
    ): Promise<CreditTermRequestResult> {
        return this.creditTermService.requestExtension(ctx, args.input);
    }

    @Query()
    @Allow(
        CustomPermission.RequestCreditTermApproval.Permission,
        CustomPermission.ApproveDiscountRequest.Permission,
        CustomPermission.ApproveSecurityLimit.Permission,
    )
    creditTermExtensionRequests(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyErpId: string },
    ): Promise<CreditTermExtensionView[]> {
        return this.creditTermService.list(ctx, args.counterpartyErpId);
    }

    @Query()
    @Allow(
        CustomPermission.RequestCreditTermApproval.Permission,
        CustomPermission.ApproveDiscountRequest.Permission,
        CustomPermission.ApproveSecurityLimit.Permission,
    )
    creditTermExtensionRequestList(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: CreditTermListOptions },
    ): Promise<CreditTermExtensionPage> {
        return this.listService.list(ctx, args.options ?? {});
    }

    @Transaction()
    @Mutation()
    @Allow(
        CustomPermission.ApproveDiscountRequest.Permission,
        CustomPermission.ApproveSecurityLimit.Permission,
    )
    async decideCreditTermRequest(
        @Ctx() ctx: RequestContext,
        @Args() args: { requestId: ID; decision: ApprovalStepDecision; comment?: string },
    ): Promise<ApprovalRequest> {
        return this.creditTermService.decideAndApply(
            ctx,
            args.requestId,
            args.decision,
            args.comment,
        );
    }
}
