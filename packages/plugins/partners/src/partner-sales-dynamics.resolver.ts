import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import { PartnerSalesDynamicsService } from './partner-sales-dynamics.service';

@Resolver()
export class PartnerSalesDynamicsResolver {
    constructor(private readonly service: PartnerSalesDynamicsService) {}

    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    partnerSalesDynamics(
        @Ctx() ctx: RequestContext,
        @Args('partnerId') partnerId: ID,
        @Args('input')
        input: {
            from: Date;
            to: Date;
            brandNames?: string[] | null;
            timeZone?: string | null;
        },
    ): Promise<unknown> {
        if (!ctx.userHasPermissions([CustomPermission.ReadPartners.Permission]))
            throw new ForbiddenError();
        return this.service.query(ctx, entityId(partnerId), {
            from: input.from,
            to: input.to,
            brandNames: input.brandNames ?? [],
            timeZone: input.timeZone,
        });
    }
}
