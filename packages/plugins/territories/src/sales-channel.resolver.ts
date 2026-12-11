import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import { SalesChannelService } from './sales-channel.service';
import { TerritoryControlService } from './territory-control.service';
import type {
    CounterpartyGroupDto,
    SalesChannelDto,
    SalesChannelListOptions,
    TerritoryControlDto,
} from './types';

const READ = CustomPermission.ReadTerritories.Permission;
const MANAGE = CustomPermission.ManageSalesChannels.Permission;

// Everyone who reads territories reads the directory (the pickers); only its owner changes it.
@Resolver()
export class SalesChannelResolver {
    constructor(
        private readonly channels: SalesChannelService,
        private readonly controls: TerritoryControlService,
    ) {}

    @Query()
    @Allow(READ)
    salesChannels(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: SalesChannelListOptions },
    ): Promise<{ items: SalesChannelDto[]; totalItems: number }> {
        return this.channels.list(ctx, args.options);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    createSalesChannel(
        @Ctx() ctx: RequestContext,
        @Args() args: { name: string },
    ): Promise<SalesChannelDto> {
        return this.channels.create(ctx, args.name);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    renameSalesChannel(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; name: string },
    ): Promise<SalesChannelDto> {
        return this.channels.rename(ctx, entityId(args.id), args.name);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setSalesChannelActive(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; active: boolean },
    ): Promise<SalesChannelDto> {
        return this.channels.setActive(ctx, entityId(args.id), args.active);
    }

    @Query()
    @Allow(READ)
    territoryControls(@Ctx() ctx: RequestContext): Promise<TerritoryControlDto[]> {
        return this.controls.list(ctx);
    }

    @Query()
    @Allow(MANAGE, CustomPermission.ManagePartnerStructure.Permission)
    counterpartyGroups(
        @Ctx() ctx: RequestContext,
        @Args() args: { search?: string; take?: number },
    ): Promise<CounterpartyGroupDto[]> {
        return this.controls.groups(ctx, args);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setTerritoryControl(
        @Ctx() ctx: RequestContext,
        @Args() args: { groupErpId: string; channelId: ID; controlled: boolean },
    ): Promise<boolean> {
        return this.controls.set(ctx, args.groupErpId, entityId(args.channelId), args.controlled);
    }
}
