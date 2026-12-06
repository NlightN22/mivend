import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { FadingService } from './fading.service';
import type { FadingListOptions } from './fading.types';

@Resolver()
export class FadingResolver {
    constructor(private readonly fading: FadingService) {}

    @Query()
    @Allow(CustomPermission.ReadTerritories.Permission)
    fadingCustomers(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: FadingListOptions },
    ): ReturnType<FadingService['list']> {
        if (!ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission])) {
            throw new ForbiddenError();
        }
        return this.fading.list(ctx, args.options);
    }
}
