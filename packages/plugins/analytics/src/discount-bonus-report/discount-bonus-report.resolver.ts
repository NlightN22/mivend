import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { DiscountBonusReportService } from './discount-bonus-report.service';
import type { DiscountBonusInput } from './discount-bonus-report.service';
import type { DiscountBonusResult } from './discount-bonus-report.types';

@Resolver()
export class DiscountBonusReportResolver {
    constructor(private readonly service: DiscountBonusReportService) {}

    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    discountBonusReport(
        @Ctx() ctx: RequestContext,
        @Args('input') input: DiscountBonusInput,
    ): Promise<DiscountBonusResult> {
        return this.service.query(ctx, input);
    }
}
