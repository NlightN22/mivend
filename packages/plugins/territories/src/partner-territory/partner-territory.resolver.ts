import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import {
    PartnerTerritoryBackfillService,
    type PartnerTerritoryBackfillResult,
} from './partner-territory-backfill.service';
import { PartnerTerritoryReadService } from './partner-territory-read.service';
import type {
    PartnerTerritoryConflictDto,
    PartnerTerritoryMemberDto,
    PartnerTerritoryMemberListOptions,
} from './partner-territory-types';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

@Resolver()
export class PartnerTerritoryResolver {
    constructor(
        private readonly read: PartnerTerritoryReadService,
        private readonly backfill: PartnerTerritoryBackfillService,
    ) {}

    @Query()
    @Allow(READ)
    territoryPartnerMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; options?: PartnerTerritoryMemberListOptions },
    ): Promise<{ items: PartnerTerritoryMemberDto[]; totalItems: number }> {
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

    @Query()
    @Allow(READ)
    partnerTerritoryConflicts(
        @Ctx() ctx: RequestContext,
        @Args() args: { take?: number; skip?: number },
    ): Promise<{ items: PartnerTerritoryConflictDto[]; totalItems: number }> {
        return this.read.conflicts(ctx, args.take, args.skip);
    }

    // No @Transaction: each batch commits on its own so an interrupted run keeps what it wrote.
    @Mutation()
    @Allow(EDIT)
    backfillPartnerTerritoryMembers(
        @Ctx() ctx: RequestContext,
        @Args() args: { dryRun: boolean },
    ): Promise<PartnerTerritoryBackfillResult> {
        return this.backfill.run(ctx, args.dryRun);
    }
}
