import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext, TransactionalConnection } from '@vendure/core';

import { PriceTypeAccessService } from '@mivend/plugin-access-control';

import { DiscountGrantRequest } from './discount-grant-request.entity';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { priceTypesOf } from './ladder-rules';
import type { MarketingActivityView } from './marketing-activity.types';

@Resolver('MarketingActivity')
export class MarketingActivityPriceTypesResolver {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly priceTypeAccess: PriceTypeAccessService,
    ) {}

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
        const all = request?.payload ? priceTypesOf(request.payload) : [activity.priceTypeCode];
        const allowed = new Set(await this.priceTypeAccess.allowedCodes(ctx));
        return all.filter(code => allowed.has(code));
    }
}
