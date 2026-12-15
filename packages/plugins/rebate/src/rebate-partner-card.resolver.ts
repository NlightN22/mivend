import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { RebatePartnerCardService, type ProgramCheck } from './rebate-partner-card.service';
import { assertSeesPartners } from './rebate-identity';

const READ = CustomPermission.ReadRebate.Permission;

@Resolver()
export class RebatePartnerCardResolver {
    constructor(private readonly cards: RebatePartnerCardService) {}

    @Query()
    @Allow(READ)
    rebatePartnerCard(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerUuid: string },
    ): Promise<Record<string, unknown>> {
        assertSeesPartners(ctx);
        return this.cards.card(ctx, args.partnerUuid);
    }

    @Query()
    @Allow(READ)
    rebateProgramPartnerCheck(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; partnerUuid: string },
    ): Promise<ProgramCheck> {
        assertSeesPartners(ctx);
        return this.cards.check(ctx, args.programUuid, args.partnerUuid);
    }
}
