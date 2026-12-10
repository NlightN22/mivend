import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PartnerPortalUsersService } from './partner-portal-users.service';
import type { PartnerPortalCounterpartyDto } from './types';

@Resolver()
export class PartnerPortalUsersResolver {
    constructor(private readonly portalUsers: PartnerPortalUsersService) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    partnerPortalUsers(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; take?: number; skip?: number },
    ): Promise<{ items: PartnerPortalCounterpartyDto[]; totalItems: number }> {
        if (!ctx.userHasPermissions([CustomPermission.ManageCounterpartyPortalAccess.Permission]))
            throw new ForbiddenError();
        const id = Number(args.partnerId);
        if (!Number.isInteger(id) || id <= 0) throw new UserInputError('Invalid id');
        return this.portalUsers.list(ctx, id, args);
    }
}
