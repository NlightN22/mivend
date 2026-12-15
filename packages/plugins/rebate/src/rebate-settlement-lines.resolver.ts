import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { assertSeesPartners } from './rebate-identity';
import {
    RebateSettlementLinesReadService,
    type SettlementLinePage,
} from './rebate-settlement-lines-read.service';
import { RebateVisibilityService } from './rebate-visibility.service';

@Resolver()
export class RebateSettlementLinesResolver {
    constructor(
        private readonly lines: RebateSettlementLinesReadService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadRebate.Permission)
    async rebateSettlementLines(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; take?: number; skip?: number },
    ): Promise<SettlementLinePage> {
        assertSeesPartners(ctx);
        await this.visibility.assertSettlement(ctx, args.uuid);
        return this.lines.page(ctx, args.uuid, args.take, args.skip);
    }
}
