import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import {
    PartnerTerritoryBackfillService,
    type PartnerTerritoryBackfillResult,
} from './partner-territory-backfill.service';
import { PartnerTerritoryReadService } from './partner-territory-read.service';
import { TerritoryParityService } from './territory-parity.service';
import type {
    PartnerTerritoryConflictDto,
    PartnerTerritoryMemberDto,
    PartnerTerritoryMemberListOptions,
    TerritoryParityDto,
    TerritoryPartnerRowDto,
} from './partner-territory-types';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

@Resolver()
export class PartnerTerritoryResolver {
    constructor(
        private readonly read: PartnerTerritoryReadService,
        private readonly backfill: PartnerTerritoryBackfillService,
        private readonly parity: TerritoryParityService,
    ) {}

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

    @Query()
    @Allow(READ)
    partnerTerritoryConflicts(
        @Ctx() ctx: RequestContext,
        @Args() args: { take?: number; skip?: number },
    ): Promise<{ items: PartnerTerritoryConflictDto[]; totalItems: number }> {
        return this.read.conflicts(ctx, args.take, args.skip);
    }

    @Query()
    @Allow(READ)
    territoryCutoverParity(
        @Ctx() ctx: RequestContext,
        @Args() args: { asOf?: string; take?: number },
    ): Promise<TerritoryParityDto> {
        return this.parity.report(ctx, args.asOf, args.take);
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
