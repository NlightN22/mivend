import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PlanCoverageProductsService } from './plan-coverage-products.service';
import { PlanCoverageService } from './plan-coverage.service';
import type { PlanCoverageListArgs } from './plan-coverage.types';

const READ = CustomPermission.ReadTerritories.Permission;

// Both rights: the answer says what a plan holds about the territories the caller sees.
const assertPlans = (ctx: RequestContext): void => {
    if (!ctx.userHasPermissions([CustomPermission.ReadSalesPlans.Permission])) {
        throw new ForbiddenError();
    }
};

const numericId = (value: ID): number => {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new UserInputError('Invalid id');
    return id;
};

@Resolver()
export class PlanCoverageResolver {
    constructor(
        private readonly coverage: PlanCoverageService,
        private readonly products: PlanCoverageProductsService,
    ) {}

    @Query()
    @Allow(READ)
    territoryPlanCoverage(
        @Ctx() ctx: RequestContext,
        @Args() args: { type: string },
    ): ReturnType<PlanCoverageService['summary']> {
        assertPlans(ctx);
        return this.coverage.summary(ctx, args.type);
    }

    @Query()
    @Allow(READ)
    territoryPlanStates(
        @Ctx() ctx: RequestContext,
        @Args() args: { type: string; options?: PlanCoverageListArgs },
    ): ReturnType<PlanCoverageService['territories']> {
        assertPlans(ctx);
        return this.coverage.territories(ctx, args.type, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    territoryOutsidePlanCustomers(
        @Ctx() ctx: RequestContext,
        @Args() args: { type: string; options?: PlanCoverageListArgs },
    ): ReturnType<PlanCoverageService['customers']> {
        assertPlans(ctx);
        return this.coverage.customers(ctx, args.type, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    territoryOutsidePlanProducts(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            territoryId: ID;
            counterpartyId: ID;
            search?: string;
            skip?: number;
            take?: number;
        },
    ): ReturnType<PlanCoverageProductsService['products']> {
        assertPlans(ctx);
        return this.products.products(ctx, {
            ...args,
            territoryId: numericId(args.territoryId),
            counterpartyId: numericId(args.counterpartyId),
        });
    }
}
