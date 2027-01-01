import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import { DEFAULT_SEGMENT_NAMES } from './primary-resolution-read';
import {
    PartnerPrimaryTerritoryResolutionService,
    type ResolutionResult,
} from './primary-resolution.service';

const MAX_PAGE = 500;

interface Input {
    dryRun: boolean;
    confirmationToken?: string | null;
    allowDegraded?: boolean | null;
    b2bChannelName?: string | null;
    b2cChannelName?: string | null;
    take?: number | null;
    skip?: number | null;
    rule?: number | null;
}

// Superadmin only: a one-off data step that closes memberships; no default role holds this right.
@Resolver()
export class PartnerPrimaryTerritoryResolutionResolver {
    constructor(private readonly service: PartnerPrimaryTerritoryResolutionService) {}

    @Mutation()
    @Allow(Permission.SuperAdmin)
    async resolveDualSegmentPrimaryTerritories(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: Input },
    ): Promise<
        Omit<ResolutionResult, 'rows'> & { rows: ResolutionResult['rows']; rowsTotal: number }
    > {
        const { input } = args;
        const result = await this.service.run(ctx, {
            dryRun: input.dryRun,
            confirmationToken: input.confirmationToken,
            allowDegraded: input.allowDegraded ?? false,
            segments: {
                b2b: input.b2bChannelName ?? DEFAULT_SEGMENT_NAMES.b2b,
                b2c: input.b2cChannelName ?? DEFAULT_SEGMENT_NAMES.b2c,
            },
            actorAdministratorId: await this.service.actorAdministratorId(ctx),
        });
        const wanted = input.rule ? result.rows.filter(r => r.rule === input.rule) : result.rows;
        const skip = Math.max(input.skip ?? 0, 0);
        const take = Math.min(Math.max(input.take ?? 100, 1), MAX_PAGE);
        return { ...result, rowsTotal: wanted.length, rows: wanted.slice(skip, skip + take) };
    }
}
