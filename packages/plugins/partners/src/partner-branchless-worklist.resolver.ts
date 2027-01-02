import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    PartnerBranchlessWorklistService,
    type BranchlessArgs,
    type BranchlessCounterpartyDto,
} from './partner-branchless-worklist.service';

@Resolver()
export class PartnerBranchlessWorklistResolver {
    constructor(private readonly worklist: PartnerBranchlessWorklistService) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    counterpartiesWithoutBranch(
        @Ctx() ctx: RequestContext,
        @Args() args: BranchlessArgs,
    ): Promise<{ items: BranchlessCounterpartyDto[]; totalItems: number }> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission]))
            throw new ForbiddenError();
        return this.worklist.list(ctx, args);
    }
}
