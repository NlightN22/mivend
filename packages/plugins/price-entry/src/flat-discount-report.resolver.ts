import { Args, Query, Resolver } from '@nestjs/graphql';
import {
    Allow,
    Ctx,
    ForbiddenError,
    PaginatedList,
    Permission,
    RequestContext,
} from '@vendure/core';
import { seesClientNames, seesPartners } from '@mivend/plugin-access-control';

import { FlatDiscountReportService } from './flat-discount-report.service';
import type {
    FlatDiscountPartnerRow,
    FlatDiscountReportOptions,
} from './flat-discount-report.types';

@Resolver()
export class FlatDiscountReportResolver {
    constructor(private service: FlatDiscountReportService) {}

    // Same right as the discount lists; the report is made of client and partner names, so it needs the right to see them; partners only with the partners right.
    @Query()
    @Allow(Permission.ReadCatalog)
    flatDiscountReport(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: FlatDiscountReportOptions },
    ): Promise<PaginatedList<FlatDiscountPartnerRow>> {
        if (!seesClientNames(ctx)) throw new ForbiddenError();
        return this.service.findVisible(ctx, args.options ?? {}, seesPartners(ctx));
    }
}
