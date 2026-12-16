import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import { PartnerFinanceService } from './partner-finance.service';
import type { PartnerFinanceDto } from './types';

@Resolver()
export class PartnerFinanceResolver {
    constructor(private readonly finance: PartnerFinanceService) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    partnerFinance(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID },
    ): Promise<PartnerFinanceDto | null> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission]))
            throw new ForbiddenError();
        return this.finance.read(ctx, entityId(args.partnerId));
    }
}
