import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CompanyGapService } from './company-gap.service';

@Resolver()
export class CompanyGapResolver {
    constructor(private readonly gap: CompanyGapService) {}

    @Query()
    @Allow(CustomPermission.ReadSalesPlans.Permission)
    salesPlanCompanyGap(
        @Ctx() ctx: RequestContext,
        @Args() args: { month: string },
    ): ReturnType<CompanyGapService['read']> {
        return this.gap.read(ctx, args.month);
    }
}
