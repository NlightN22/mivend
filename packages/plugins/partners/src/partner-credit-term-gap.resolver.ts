import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import type { ListFilter, ListSort } from 'shared';

import {
    PartnerCreditTermGapWorklistService,
    type CreditTermGapDto,
} from './partner-credit-term-gap-worklist.service';

@Resolver()
export class PartnerCreditTermGapResolver {
    constructor(private readonly worklist: PartnerCreditTermGapWorklistService) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    creditTermGaps(
        @Ctx() ctx: RequestContext,
        @Args() args: { filter?: ListFilter; sort?: ListSort; take?: number; skip?: number },
    ): Promise<{ items: CreditTermGapDto[]; totalItems: number }> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission]))
            throw new ForbiddenError();
        return this.worklist.list(ctx, args);
    }
}
