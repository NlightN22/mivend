import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { CountSplitKind } from './count-split-names.service';
import { CountSplitService, type CountSplitDto } from './count-split.service';

@Resolver()
export class CountSplitResolver {
    constructor(private readonly split: CountSplitService) {}

    @Query()
    @Allow(CustomPermission.ReadSalesPlans.Permission)
    salesPlanCountSplit(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { planId: ID; lineId: ID; kpiCode: string; month: string; by: CountSplitKind },
    ): Promise<CountSplitDto> {
        return this.split.split(ctx, {
            planId: Number(args.planId),
            lineId: Number(args.lineId),
            kpiCode: args.kpiCode,
            month: args.month,
            by: args.by,
            mayReadFact: ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission]),
        });
    }
}
