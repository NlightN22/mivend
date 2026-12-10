import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import type { CounterpartyFilterParameter } from '@mivend/plugin-counterparty';

import {
    PartnerTaxIdWorklistService,
    type TaxIdDefectDto,
} from './partner-tax-id-worklist.service';

@Resolver()
export class PartnerTaxIdWorklistResolver {
    constructor(private readonly worklist: PartnerTaxIdWorklistService) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    counterpartiesWithoutTaxId(
        @Ctx() ctx: RequestContext,
        @Args() args: { filter?: CounterpartyFilterParameter; take?: number; skip?: number },
    ): Promise<{ items: TaxIdDefectDto[]; totalItems: number }> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission]))
            throw new ForbiddenError();
        return this.worklist.list(ctx, args);
    }
}
