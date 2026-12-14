import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    SpecialTermsEconomicsService,
    type SpecialTermsEconomics,
    type SpecialTermsEconomicsInput,
} from './special-terms-economics.service';
import {
    SpecialTermsPaybackService,
    type SpecialTermsPayback,
} from './special-terms-payback.service';

@Resolver()
export class SpecialTermsEconomicsResolver {
    constructor(
        private readonly economics: SpecialTermsEconomicsService,
        private readonly payback: SpecialTermsPaybackService,
    ) {}

    // Turnover figures, so the right of the turnover reports.
    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    specialTermsEconomics(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: SpecialTermsEconomicsInput },
    ): Promise<SpecialTermsEconomics> {
        return this.economics.estimate(ctx, args.input);
    }

    // Allow is any-of: the service also requires the confidential price right.
    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    specialTermsPayback(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: SpecialTermsEconomicsInput },
    ): Promise<SpecialTermsPayback> {
        return this.payback.estimate(ctx, args.input);
    }
}
