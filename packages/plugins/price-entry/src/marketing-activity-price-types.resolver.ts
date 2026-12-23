import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext, TransactionalConnection } from '@vendure/core';

import { DiscountGrantRequest } from './discount-grant-request.entity';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { priceTypesOf } from './ladder-rules';
import type { MarketingActivityView } from './marketing-activity.types';

@Resolver('MarketingActivity')
export class MarketingActivityPriceTypesResolver {
    constructor(private readonly connection: TransactionalConnection) {}

    @ResolveField()
    async priceTypeCodes(
        @Ctx() ctx: RequestContext,
        @Parent() activity: MarketingActivityView,
    ): Promise<string[]> {
        const entry = await this.connection
            .getRepository(ctx, DiscountRegistryEntry)
            .findOne({ where: { id: Number(activity.registryEntryId) } });
        const request = entry?.grantRequestId
            ? await this.connection
                  .getRepository(ctx, DiscountGrantRequest)
                  .findOne({ where: { id: Number(entry.grantRequestId) } })
            : null;
        return request?.payload ? priceTypesOf(request.payload) : [activity.priceTypeCode];
    }
}
