import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    GapReportService,
    type ListArgs,
    type PartnerGapDto,
    type TerritoryOverlapDto,
} from './gap-report.service';

const READ = CustomPermission.ReadTerritories.Permission;

@Resolver()
export class GapReportResolver {
    constructor(private readonly gaps: GapReportService) {}

    @Query()
    @Allow(READ)
    partnerProductGaps(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: ListArgs },
    ): Promise<{ items: PartnerGapDto[]; totalItems: number }> {
        return this.gaps.partnerGaps(ctx, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    territoryProductOverlaps(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: ListArgs },
    ): Promise<{ items: TerritoryOverlapDto[]; totalItems: number }> {
        return this.gaps.overlaps(ctx, args.options ?? {});
    }
}
