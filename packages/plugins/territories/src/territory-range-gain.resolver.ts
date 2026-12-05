import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import {
    RangeGainService,
    type ApplyRangeGainInput,
    type RangeGainPreviewDto,
} from './product/range-gain.service';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

@Resolver()
export class TerritoryRangeGainResolver {
    constructor(private readonly gains: RangeGainService) {}

    @Query()
    @Allow(READ)
    territoryRangeGain(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; search?: string; skip?: number; take?: number },
    ): Promise<RangeGainPreviewDto> {
        return this.gains.preview(ctx, entityId(args.territoryId), args);
    }

    // No @Transaction: the service commits under the channel lock and then rechecks the violation.
    @Mutation()
    @Allow(EDIT)
    applyTerritoryRangeGain(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; effectiveDate: string; productCount: number },
    ): Promise<ApplyRangeGainInput> {
        return this.gains.apply(ctx, entityId(args.territoryId), args);
    }
}
