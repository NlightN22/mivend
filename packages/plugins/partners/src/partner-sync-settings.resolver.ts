import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PartnerSyncAdminService, type PartnerSyncView } from './sync/partner-sync-admin.service';

const MANAGE = CustomPermission.ManagePartnerStructure.Permission;

@Resolver()
export class PartnerSyncSettingsResolver {
    constructor(private readonly admin: PartnerSyncAdminService) {}

    @Query()
    @Allow(MANAGE)
    partnerSyncSettings(@Ctx() ctx: RequestContext): Promise<PartnerSyncView> {
        return this.admin.view(ctx);
    }

    @Mutation()
    @Allow(MANAGE)
    setPartnerSyncSettings(
        @Ctx() ctx: RequestContext,
        @Args() args: { groupErpId?: string | null; intervalMinutes?: number | null },
    ): Promise<PartnerSyncView> {
        return this.admin.set(ctx, args.groupErpId ?? null, args.intervalMinutes ?? null);
    }
}
