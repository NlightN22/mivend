import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { PartnerTotalPeopleService } from './partner-total-people.service';
import { PartnerTotalService } from './partner-total.service';
import type { PartnerTotalListArgs, PartnerTotalPeriod } from './partner-total.types';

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
export class PartnerTotalResolver {
    constructor(
        private readonly totals: PartnerTotalService,
        private readonly people: PartnerTotalPeopleService,
    ) {}

    @Query()
    @Allow(READ)
    partnerPlanTotalLevel(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { period: PartnerTotalPeriod; person?: string; skip?: number; take?: number },
    ): ReturnType<PartnerTotalPeopleService['level']> {
        assertPlans(ctx);
        return this.people.level(ctx, args.period, args.person || null, args);
    }

    @Query()
    @Allow(READ)
    partnerPlanTotals(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { period: PartnerTotalPeriod; person?: string; options?: PartnerTotalListArgs },
    ): ReturnType<PartnerTotalService['list']> {
        assertPlans(ctx);
        return this.totals.list(ctx, args.period, args.person || null, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    partnerPlanTotalsFor(
        @Ctx() ctx: RequestContext,
        @Args() args: { period: PartnerTotalPeriod; partnerIds: ID[] },
    ): ReturnType<PartnerTotalService['forPartners']> {
        assertPlans(ctx);
        return this.totals.forPartners(ctx, args.period, args.partnerIds.map(numericId));
    }
}
