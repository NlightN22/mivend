import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, PaginatedList, Permission, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission, PriceTypeAccessService } from '@mivend/plugin-access-control';

import { MarketingActivityService } from './marketing-activity.service';
import type {
    CreateMarketingActivityInput,
    MarketingActivityListOptions,
    MarketingActivityView,
} from './marketing-activity.types';

@Resolver()
export class MarketingActivityResolver {
    constructor(
        private readonly service: MarketingActivityService,
        private readonly priceTypeAccess: PriceTypeAccessService,
    ) {}

    @Query()
    @Allow(Permission.ReadCatalog)
    async marketingActivityPage(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: MarketingActivityListOptions },
    ): Promise<PaginatedList<MarketingActivityView>> {
        return this.service.findAllPaginated(
            ctx,
            args.options ?? {},
            await this.priceTypeAccess.allowedCodes(ctx),
        );
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async marketingActivity(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<MarketingActivityView | null> {
        return this.service.findOne(ctx, args.id, await this.priceTypeAccess.allowedCodes(ctx));
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async createMarketingActivity(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CreateMarketingActivityInput },
    ): Promise<MarketingActivityView> {
        await this.priceTypeAccess.assertCodeAllowed(ctx, args.input.priceTypeCode);
        return this.service.create(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async publishMarketingActivity(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; published: boolean },
    ): Promise<MarketingActivityView> {
        return this.service.setPublished(
            ctx,
            args.id,
            args.published,
            await this.priceTypeAccess.allowedCodes(ctx),
        );
    }
}
