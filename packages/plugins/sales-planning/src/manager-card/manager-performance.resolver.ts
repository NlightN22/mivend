import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ManagerPerformanceService } from './manager-performance.service';

@Resolver()
export class ManagerPerformanceResolver {
    constructor(private readonly performance: ManagerPerformanceService) {}

    @Query()
    @Allow(CustomPermission.ReadSalesPlans.Permission)
    salesPlanManagerPerformance(
        @Ctx() ctx: RequestContext,
        @Args() args: { administratorId: string; month: string },
    ): ReturnType<ManagerPerformanceService['read']> {
        return this.performance.read(ctx, String(args.administratorId), args.month);
    }
}
