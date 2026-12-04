import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type {
    SalesPlanCancellationDto,
    SalesPlanCancellationStateDto,
} from './sales-plan-api.types';
import { SalesPlanCancellationService } from './sales-plan-cancellation.service';

const READ = CustomPermission.ReadSalesPlans.Permission;
const SUBMIT = CustomPermission.SubmitSalesPlans.Permission;

@Resolver()
export class SalesPlanCancellationResolver {
    constructor(private readonly cancellations: SalesPlanCancellationService) {}

    @Query()
    @Allow(READ)
    salesPlanCancellationState(
        @Ctx() ctx: RequestContext,
        @Args() args: { planId: ID },
    ): Promise<SalesPlanCancellationStateDto> {
        return this.cancellations.state(ctx, Number(args.planId), ctx.userHasPermissions([SUBMIT]));
    }

    @Mutation()
    @Transaction()
    @Allow(SUBMIT)
    requestSalesPlanCancellation(
        @Ctx() ctx: RequestContext,
        @Args() args: { planId: ID; reason: string },
    ): Promise<SalesPlanCancellationDto> {
        return this.cancellations.request(ctx, Number(args.planId), args.reason);
    }
}
