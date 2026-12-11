import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import { PartnerCommitmentSummaryService } from './partner-commitment-summary.service';
import type { PartnerCommitmentSummaryDto } from './types';

@Resolver()
export class PartnerCommitmentSummaryResolver {
    constructor(private readonly summaries: PartnerCommitmentSummaryService) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    partnerCommitmentSummaries(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerIds: ID[] },
    ): Promise<PartnerCommitmentSummaryDto[]> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission]))
            throw new ForbiddenError();
        return this.summaries.summarize(ctx, args.partnerIds.map(entityId));
    }
}
