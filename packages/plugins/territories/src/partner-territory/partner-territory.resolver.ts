import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import { PartnerTerritoryReadService } from './partner-territory-read.service';
import type {
    PartnerTerritoryMemberDto,
    PartnerTerritoryMemberListOptions,
    TerritoryPartnerRowDto,
} from './partner-territory-types';

const READ = CustomPermission.ReadTerritories.Permission;

@Resolver()
export class PartnerTerritoryResolver {
    constructor(private readonly read: PartnerTerritoryReadService) {}

    @Query()
    @Allow(READ)
    territoryPartnerMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; options?: PartnerTerritoryMemberListOptions },
    ): Promise<{ items: TerritoryPartnerRowDto[]; totalItems: number }> {
        return this.read.byTerritory(ctx, entityId(args.territoryId), args.options);
    }

    @Query()
    @Allow(READ)
    partnerTerritoryMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; options?: PartnerTerritoryMemberListOptions },
    ): Promise<{ items: PartnerTerritoryMemberDto[]; totalItems: number }> {
        return this.read.byPartner(ctx, entityId(args.partnerId), args.options);
    }
}
