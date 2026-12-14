import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    SpecialTermsEconomicsService,
    type SpecialTermsEconomics,
    type SpecialTermsEconomicsInput,
} from './special-terms-economics.service';

@Resolver()
export class SpecialTermsEconomicsResolver {
    constructor(private readonly economics: SpecialTermsEconomicsService) {}

    // Turnover figures, so the right of the turnover reports.
    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    specialTermsEconomics(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: SpecialTermsEconomicsInput },
    ): Promise<SpecialTermsEconomics> {
        return this.economics.estimate(ctx, args.input);
    }
}
