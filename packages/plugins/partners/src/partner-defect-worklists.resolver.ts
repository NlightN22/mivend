import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import type { CounterpartyFilterParameter } from '@mivend/plugin-counterparty';
import type { ListFilter } from 'shared';

import {
    PartnerPortalUsersWorklistService,
    type PortalUserWithoutPartnerDto,
} from './partner-portal-users-worklist.service';
import {
    PartnerSimilarNamesWorklistService,
    type SimilarNamePartnerDto,
} from './partner-similar-names-worklist.service';
import {
    PartnerUnmanagedWorklistService,
    type UnmanagedPartnerDto,
} from './partner-unmanaged-worklist.service';

@Resolver()
export class PartnerDefectWorklistsResolver {
    constructor(
        private readonly unmanaged: PartnerUnmanagedWorklistService,
        private readonly portalUsers: PartnerPortalUsersWorklistService,
        private readonly similar: PartnerSimilarNamesWorklistService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    similarNamePartners(
        @Ctx() ctx: RequestContext,
        @Args() args: { filter?: ListFilter; take?: number; skip?: number },
    ): Promise<{ items: SimilarNamePartnerDto[]; totalItems: number }> {
        return this.similar.list(ctx, args);
    }

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    partnersWithoutManager(
        @Ctx() ctx: RequestContext,
        @Args() args: { filter?: ListFilter; take?: number; skip?: number },
    ): Promise<{ items: UnmanagedPartnerDto[]; totalItems: number }> {
        return this.unmanaged.list(ctx, args);
    }

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    portalUsersWithoutPartner(
        @Ctx() ctx: RequestContext,
        @Args() args: { filter?: CounterpartyFilterParameter; take?: number; skip?: number },
    ): Promise<{ items: PortalUserWithoutPartnerDto[]; totalItems: number }> {
        if (!ctx.userHasPermissions([CustomPermission.ManageCounterpartyPortalAccess.Permission]))
            throw new ForbiddenError();
        return this.portalUsers.list(ctx, args);
    }
}
