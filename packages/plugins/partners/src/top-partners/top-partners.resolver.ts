import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    TopPartnersService,
    type TopPartnersCard,
    type TopPartnersInput,
} from './top-partners.service';

@Resolver()
export class TopPartnersResolver {
    constructor(private readonly service: TopPartnersService) {}

    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    ownTopPartners(
        @Ctx() ctx: RequestContext,
        @Args('input') input: TopPartnersInput,
    ): Promise<TopPartnersCard> {
        if (!ctx.userHasPermissions([CustomPermission.ReadPartners.Permission]))
            throw new ForbiddenError();
        return this.service.query(ctx, input);
    }
}
