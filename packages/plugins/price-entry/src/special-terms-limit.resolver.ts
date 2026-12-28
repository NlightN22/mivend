import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { SpecialTermsLimitRow } from './special-terms-limit.entity';
import { SpecialTermsLimitService } from './special-terms-limit.service';

@Resolver()
export class SpecialTermsLimitResolver {
    constructor(private readonly limits: SpecialTermsLimitService) {}

    @Query()
    @Allow(
        CustomPermission.RequestDiscountGrantApproval.Permission,
        CustomPermission.ManageCheckPolicies.Permission,
    )
    async specialTermsLimits(@Ctx() ctx: RequestContext): Promise<SpecialTermsLimitRow[]> {
        return this.limits.list(ctx);
    }

    @Mutation()
    @Allow(CustomPermission.ManageCheckPolicies.Permission)
    async setSpecialTermsLimit(
        @Ctx() ctx: RequestContext,
        @Args() args: { code: string; value: number },
    ): Promise<SpecialTermsLimitRow> {
        return this.limits.set(ctx, args.code, args.value);
    }
}
