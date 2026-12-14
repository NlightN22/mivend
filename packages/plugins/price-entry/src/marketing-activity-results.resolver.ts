import { Args, Query, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission, PriceTypeAccessService } from '@mivend/plugin-access-control';

import {
    MarketingActivityResultsService,
    type MarketingActivityResults,
} from './marketing-activity-results.service';

@Resolver()
export class MarketingActivityResultsResolver {
    constructor(
        private readonly results: MarketingActivityResultsService,
        private readonly priceTypeAccess: PriceTypeAccessService,
    ) {}

    // Turnover figures, so the right of the turnover reports.
    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    async marketingActivityResults(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<MarketingActivityResults> {
        return this.results.results(ctx, args.id, await this.priceTypeAccess.allowedCodes(ctx));
    }
}
