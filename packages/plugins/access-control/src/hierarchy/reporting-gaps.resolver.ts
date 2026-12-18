import { Args, Query, Resolver } from '@nestjs/graphql';
import { PaginatedList } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, RequestContext } from '@vendure/core';

import { CustomPermission } from '../custom-permission';
import {
    ReportingGapsService,
    type ReportingGap,
    type ReportingGapListOptions,
} from './reporting-gaps.service';

@Resolver()
export class ReportingGapsResolver {
    constructor(private readonly gaps: ReportingGapsService) {}

    // Whole-company employee names, so the access-control administration right.
    @Query()
    @Allow(CustomPermission.ManageAccessControl.Permission)
    reportingHierarchyGaps(
        @Ctx() ctx: RequestContext,
        @Args('options') options?: ReportingGapListOptions,
    ): Promise<PaginatedList<ReportingGap>> {
        return this.gaps.list(ctx, options ?? {});
    }
}
