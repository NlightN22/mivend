import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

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
    @Allow(CustomPermission.RequestCreditTermApproval.Permission)
    creditTermExtensionRequests(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyErpId: string },
    ): Promise<CreditTermExtensionView[]> {
        return this.creditTermService.list(ctx, args.counterpartyErpId);
    }

    @Query()
    @Allow(CustomPermission.RequestCreditTermApproval.Permission)
    creditTermExtensionRequestList(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: CreditTermListOptions },
    ): Promise<CreditTermExtensionPage> {
        return this.listService.list(ctx, args.options ?? {});
    }
}
