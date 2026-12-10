import { Resolver, ResolveField, Parent } from '@nestjs/graphql';
import { Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { PartnerDto } from './types';

// Plain schema fields: @Allow does not gate a @ResolveField, so the right is checked in the body.
@Resolver('Partner')
export class PartnerCreditResolver {
    @ResolveField()
    creditLimitAmount(@Ctx() ctx: RequestContext, @Parent() partner: PartnerDto): string | null {
        this.assertCanReadCredit(ctx);
        return partner.creditLimitAmount;
    }

    @ResolveField()
    creditTermDays(@Ctx() ctx: RequestContext, @Parent() partner: PartnerDto): number | null {
        this.assertCanReadCredit(ctx);
        return partner.creditTermDays;
    }

    private assertCanReadCredit(ctx: RequestContext): void {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission])) {
            throw new ForbiddenError();
        }
    }
}
