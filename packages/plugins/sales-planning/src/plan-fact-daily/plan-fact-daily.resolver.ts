import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PlanFactDailyService, type PlanFactDailyDto } from './plan-fact-daily.service';

@Resolver()
export class PlanFactDailyResolver {
    constructor(private readonly daily: PlanFactDailyService) {}

    @Query()
    @Allow(CustomPermission.ReadSalesPlans.Permission)
    salesPlanFactDaily(
        @Ctx() ctx: RequestContext,
        @Args() args: { administratorId: string; month: string; lineId?: string | null },
    ): Promise<PlanFactDailyDto> {
        return this.daily.read(
            ctx,
            String(args.administratorId),
            args.month,
            args.lineId ? String(args.lineId) : null,
        );
    }
}
