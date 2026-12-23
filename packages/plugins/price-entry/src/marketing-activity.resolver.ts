import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { ID } from '@vendure/common/lib/shared-types';
import {
    Allow,
    Ctx,
    EntityNotFoundError,
    UserInputError,
    PaginatedList,
    Permission,
    RequestContext,
    Transaction,
} from '@vendure/core';
import {
    AccessScopeService,
    CustomPermission,
    PriceTypeAccessService,
    seesClientNames,
} from '@mivend/plugin-access-control';

import { MarketingActivityRebateService } from './marketing-activity-rebate.service';
import { MarketingActivityService } from './marketing-activity.service';
import { MAX_PRICE_TYPES, priceTypesOf } from './ladder-rules';
import type {
    CreateMarketingActivityInput,
    MarketingActivityListOptions,
    MarketingActivityView,
} from './marketing-activity.types';
import { PartnerCounterpartyScopeService } from './partner-counterparty-scope.service';
import { DiscountGrantStopService } from './discount-grant-stop.service';
import { narrowByOwnership } from './registry-ownership';

@Resolver()
export class MarketingActivityResolver {
    constructor(
        private readonly service: MarketingActivityService,
        private readonly priceTypeAccess: PriceTypeAccessService,
        private readonly partnerScope: PartnerCounterpartyScopeService,
        private readonly grantStop: DiscountGrantStopService,
        private readonly accessScope: AccessScopeService,
        private readonly rebates: MarketingActivityRebateService,
    ) {}

    @Query()
    @Allow(Permission.ReadCatalog)
    async marketingActivityPage(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: MarketingActivityListOptions },
    ): Promise<PaginatedList<MarketingActivityView>> {
        const options = args.options ?? {};
        const page = await this.service.findAllPaginated(
            ctx,
            options,
            await this.priceTypeAccess.allowedCodes(ctx),
            async qb => {
                await this.partnerScope.narrow(ctx, qb, options.filter, 'current');
                await narrowByOwnership(this.accessScope, ctx, qb, options.ownership);
            },
        );
        if (seesClientNames(ctx)) await this.partnerScope.nameRows(ctx, page.items);
        return page;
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
    @Allow(CustomPermission.ManageMarketingActivity.Permission)
    async createMarketingActivity(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CreateMarketingActivityInput },
    ): Promise<MarketingActivityView> {
        const codes = priceTypesOf(args.input);
        if (codes.length > MAX_PRICE_TYPES) {
            throw new UserInputError(`An activity can name at most ${MAX_PRICE_TYPES} price types`);
        }
        for (const code of codes) {
            await this.priceTypeAccess.assertCodeAllowed(ctx, code);
        }
        return this.service.create(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageMarketingActivity.Permission)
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

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageMarketingActivity.Permission)
    async setMarketingActivityRebateProgram(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; programUuid?: string | null },
    ): Promise<MarketingActivityView> {
        return this.rebates.setProgram(
            ctx,
            args.id,
            args.programUuid ?? null,
            await this.priceTypeAccess.allowedCodes(ctx),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageMarketingActivity.Permission)
    async stopMarketingActivity(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; reason: string },
    ): Promise<MarketingActivityView> {
        const codes = await this.priceTypeAccess.allowedCodes(ctx);
        const activity = await this.service.findOne(ctx, args.id, codes);
        if (!activity) throw new EntityNotFoundError('MarketingActivity', args.id);
        if (activity.mechanicEntries.some(m => m.status === 'pending' || m.status === 'draft')) {
            throw new UserInputError(
                'A further mechanic is still waiting for approval; stop the activity after it is settled',
            );
        }
        await this.grantStop.stop(ctx, activity.registryEntryId, args.reason, codes);
        for (const extra of activity.mechanicEntries) {
            if (extra.status === 'materialized') {
                await this.grantStop.stop(ctx, extra.registryEntryId, args.reason, codes);
            }
        }
        return (await this.service.findOne(ctx, args.id, codes)) as MarketingActivityView;
    }
}
