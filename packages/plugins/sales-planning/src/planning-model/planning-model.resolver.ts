import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PlanningModelEditService } from './planning-model-edit.service';
import { PlanningModelKindService, type PlanningModelKindDto } from './planning-model-kind.service';
import {
    PlanningModelService,
    type CreatePlanningModelInput,
    type PlanningModelDto,
} from './planning-model.service';

const READ = CustomPermission.ReadSalesPlans.Permission;
const MANAGE = CustomPermission.ManageSalesPlanKpis.Permission;

type ListArgs = {
    options?: { take?: number; skip?: number; kindCode?: string; active?: boolean };
};

// Planning models: read by every plan reader, defined by the owner of the plan KPIs only.
@Resolver()
export class PlanningModelResolver {
    constructor(
        private readonly models: PlanningModelService,
        private readonly kinds: PlanningModelKindService,
        private readonly edits: PlanningModelEditService,
    ) {}

    @Query()
    @Allow(READ)
    planningModelKinds(@Ctx() ctx: RequestContext): Promise<PlanningModelKindDto[]> {
        return this.kinds.list(ctx);
    }

    @Query()
    @Allow(READ)
    planningModels(
        @Ctx() ctx: RequestContext,
        @Args() args: ListArgs,
    ): Promise<{ items: PlanningModelDto[]; totalItems: number }> {
        return this.models.list(ctx, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    planningModel(
        @Ctx() ctx: RequestContext,
        @Args() args: { id?: ID; code?: string },
    ): Promise<PlanningModelDto> {
        return this.models.read(ctx, args);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    createPlanningModel(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CreatePlanningModelInput },
    ): Promise<PlanningModelDto> {
        return this.models.create(ctx, args.input);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    updatePlanningModel(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; name: string },
    ): Promise<PlanningModelDto> {
        return this.edits.rename(ctx, args.id, args.name);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setPlanningModelCompositionPolicy(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; policy: string },
    ): Promise<PlanningModelDto> {
        return this.edits.setCompositionPolicy(ctx, args.id, args.policy);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setPlanningModelActive(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; active: boolean },
    ): Promise<PlanningModelDto> {
        return this.edits.setActive(ctx, args.id, args.active);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setPlanningModelReserveAllowed(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID; reserveAllowed: boolean },
    ): Promise<PlanningModelDto> {
        return this.edits.setReserveAllowed(ctx, args.id, args.reserveAllowed);
    }
}
