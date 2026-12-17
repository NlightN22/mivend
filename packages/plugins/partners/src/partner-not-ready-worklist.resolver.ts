import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    PartnerNotReadyWorklistService,
    type NotReadyArgs,
    type NotReadyCounterpartyDto,
} from './partner-not-ready-worklist.service';

@Resolver()
export class PartnerNotReadyWorklistResolver {
    constructor(private readonly worklist: PartnerNotReadyWorklistService) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    counterpartiesNotReadyForOrder(
        @Ctx() ctx: RequestContext,
        @Args() args: NotReadyArgs,
    ): Promise<{ items: NotReadyCounterpartyDto[]; totalItems: number }> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission]))
            throw new ForbiddenError();
        return this.worklist.list(ctx, args);
    }
}
