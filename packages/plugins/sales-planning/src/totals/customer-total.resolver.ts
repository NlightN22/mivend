import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CustomerTotalPeopleService } from './customer-total-people.service';
import { CustomerTotalService } from './customer-total.service';
import type { CustomerTotalListArgs, CustomerTotalPeriod } from './customer-total.types';

const READ = CustomPermission.ReadTerritories.Permission;

// Both rights: the answer holds plan amounts of the territories the caller sees.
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
export class CustomerTotalResolver {
    constructor(
        private readonly totals: CustomerTotalService,
        private readonly people: CustomerTotalPeopleService,
    ) {}

    @Query()
    @Allow(READ)
    customerPlanTotalLevel(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { period: CustomerTotalPeriod; person?: string; skip?: number; take?: number },
    ): ReturnType<CustomerTotalPeopleService['level']> {
        assertPlans(ctx);
        return this.people.level(ctx, args.period, args.person || null, args);
    }

    @Query()
    @Allow(READ)
    customerPlanTotals(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { period: CustomerTotalPeriod; person?: string; options?: CustomerTotalListArgs },
    ): ReturnType<CustomerTotalService['list']> {
        assertPlans(ctx);
        return this.totals.list(ctx, args.period, args.person || null, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    customerPlanTotalsFor(
        @Ctx() ctx: RequestContext,
        @Args() args: { period: CustomerTotalPeriod; counterpartyIds: ID[] },
    ): ReturnType<CustomerTotalService['forCustomers']> {
        assertPlans(ctx);
        return this.totals.forCustomers(ctx, args.period, args.counterpartyIds.map(numericId));
    }
}
