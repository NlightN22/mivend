import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { AllocationMethod } from './allocation-rules';
import type { AllocationPreviewDto, AllocationRequest } from './allocation-types';
import type { SalesPlanVersionDto } from './sales-plan-api.types';
import { SalesPlanAllocationService } from './sales-plan-allocation.service';
import type { PlanBasis } from './types';

const EDIT = CustomPermission.EditSalesPlans.Permission;
const ANALYTICS = CustomPermission.ReadAnalytics.Permission;

interface AllocationInputArgs {
    versionId: ID;
    parentLineId: ID;
    method: AllocationMethod;
    reserveAmount: number;
    figures?: Array<{ lineId: ID; value: number }> | null;
    historyBasis?: PlanBasis | null;
    historyFrom?: string | null;
    historyTo?: string | null;
}

const requestOf = (input: AllocationInputArgs): AllocationRequest => ({
    versionId: Number(input.versionId),
    parentLineId: Number(input.parentLineId),
    method: input.method,
    reserveAmount: input.reserveAmount,
    figures: (input.figures ?? []).map(f => ({ lineId: String(f.lineId), value: f.value })),
    historyBasis: input.historyBasis ?? null,
    historyFrom: input.historyFrom ?? null,
    historyTo: input.historyTo ?? null,
});

@Resolver()
export class SalesPlanAllocationResolver {
    constructor(private readonly allocation: SalesPlanAllocationService) {}

    @Query()
    @Allow(EDIT)
    previewSalesPlanAllocation(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: AllocationInputArgs },
    ): Promise<AllocationPreviewDto> {
        return this.allocation.preview(
            ctx,
            requestOf(args.input),
            ctx.userHasPermissions([ANALYTICS]),
        );
    }

    @Mutation()
    @Allow(EDIT)
    allocateSalesPlanLine(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: AllocationInputArgs },
    ): Promise<SalesPlanVersionDto> {
        return this.allocation.apply(
            ctx,
            requestOf(args.input),
            ctx.userHasPermissions([ANALYTICS]),
        );
    }
}
