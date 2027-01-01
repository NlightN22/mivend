import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CompanyCountChannelService } from './company-count-channels.service';
import type { CompanyCountChannelDto } from './company-count-rows';

@Resolver()
export class CompanyCountResolver {
    constructor(private readonly channels: CompanyCountChannelService) {}

    @Query()
    @Allow(CustomPermission.ReadSalesPlans.Permission)
    salesPlanCompanyCountChannels(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: string },
    ): Promise<CompanyCountChannelDto[]> {
        return this.channels.read(
            ctx,
            Number(args.versionId),
            ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission]),
        );
    }
}
