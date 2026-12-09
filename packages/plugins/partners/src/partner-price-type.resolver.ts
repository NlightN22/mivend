import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext } from '@vendure/core';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';

import type { PartnerDto } from './types';

@Resolver('Partner')
export class PartnerPriceTypeResolver {
    constructor(private readonly priceTypeAccess: PriceTypeAccessService) {}

    @ResolveField()
    async defaultPriceType(
        @Ctx() ctx: RequestContext,
        @Parent() partner: PartnerDto,
    ): Promise<string | null> {
        if (!partner.defaultPriceType) return null;
        const allowed = await this.priceTypeAccess.isCodeAllowed(ctx, partner.defaultPriceType, {
            contextCodes: [partner.defaultPriceType],
        });
        return allowed ? partner.defaultPriceType : null;
    }
}
