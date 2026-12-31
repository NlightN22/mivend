import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CycleProfileService, type CycleProfileDto } from './cycle-profile.service';
import { CycleWindowReadService, type CycleWindowProgressDto } from './cycle-window-read.service';
import {
    CycleWindowService,
    type CycleWindowDto,
    type CycleWindowInput,
} from './cycle-window.service';

const READ = CustomPermission.ReadSalesPlans.Permission;
const EDIT = CustomPermission.EditSalesPlans.Permission;

@Resolver()
export class CycleWindowResolver {
    constructor(
        private readonly windows: CycleWindowService,
        private readonly reads: CycleWindowReadService,
        private readonly profiles: CycleProfileService,
    ) {}

    @Query()
    @Allow(READ)
    cycleWindows(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId?: ID; partnerId?: ID },
    ): Promise<CycleWindowDto[]> {
        return this.reads.list(ctx, {
            territoryId: args.territoryId === undefined ? undefined : Number(args.territoryId),
            partnerId: args.partnerId === undefined ? undefined : String(args.partnerId),
        });
    }

    @Query()
    @Allow(READ)
    cycleWindowProgress(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<CycleWindowProgressDto | null> {
        return this.reads.progress(
            ctx,
            String(args.id),
            ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission]),
        );
    }

    @Query()
    @Allow(READ)
    partnerCycleProfile(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID },
    ): Promise<CycleProfileDto> {
        return this.profiles.get(ctx, String(args.partnerId));
    }

    @Mutation()
    @Allow(EDIT)
    saveCycleWindow(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            input: Omit<CycleWindowInput, 'territoryId' | 'partnerId' | 'id'> & {
                id?: ID;
                territoryId: ID;
                partnerId: ID;
            };
        },
    ): Promise<CycleWindowDto> {
        const { input } = args;
        return this.windows.upsert(ctx, {
            ...input,
            id: input.id === undefined || input.id === null ? undefined : String(input.id),
            territoryId: Number(input.territoryId),
            partnerId: String(input.partnerId),
        });
    }

    @Mutation()
    @Allow(EDIT)
    removeCycleWindow(@Ctx() ctx: RequestContext, @Args() args: { id: ID }): Promise<boolean> {
        return this.windows.remove(ctx, String(args.id));
    }

    @Mutation()
    @Allow(EDIT)
    setPartnerCycleProfile(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CycleProfileDto },
    ): Promise<CycleProfileDto> {
        return this.profiles.set(ctx, { ...args.input, partnerId: String(args.input.partnerId) });
    }
}
