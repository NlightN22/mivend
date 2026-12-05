import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { MAX_TAKE } from 'shared';

import { SalesPlanFactService, type SalesPlanFactDto } from './sales-plan-fact.service';
import {
    SalesPlanFrozenCustomersService,
    type FrozenCustomerDto,
    type FrozenListOptions,
} from './sales-plan-frozen-customers.service';
import {
    SalesPlanFrozenPairsService,
    type FrozenPairPage,
} from './sales-plan-frozen-pairs.service';

const READ = CustomPermission.ReadSalesPlans.Permission;

@Resolver()
export class SalesPlanFrozenResolver {
    constructor(
        private readonly customers: SalesPlanFrozenCustomersService,
        private readonly pairs: SalesPlanFrozenPairsService,
        private readonly fact: SalesPlanFactService,
    ) {}

    @Query()
    @Allow(READ)
    salesPlanFrozenCustomers(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; metric: string; options?: FrozenListOptions },
    ): Promise<{ items: FrozenCustomerDto[]; totalItems: number }> {
        return this.customers.list(ctx, Number(args.versionId), args.metric, args.options);
    }

    @Query()
    @Allow(READ)
    salesPlanFrozenPairs(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; options?: FrozenListOptions },
    ): Promise<FrozenPairPage> {
        return this.pairs.list(ctx, Number(args.versionId), args.options);
    }

    @Query()
    @Allow(READ)
    salesPlanLineFacts(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID; lineIds: ID[] },
    ): Promise<SalesPlanFactDto> {
        if (args.lineIds.length > MAX_TAKE) throw new UserInputError(`At most ${MAX_TAKE} lines`);
        return this.fact.fact(
            ctx,
            Number(args.versionId),
            null,
            ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission]),
            args.lineIds.map(Number),
        );
    }
}
