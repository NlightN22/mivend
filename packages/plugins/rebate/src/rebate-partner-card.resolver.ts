import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { RebatePartnerCardService, type ProgramCheck } from './rebate-partner-card.service';
import { assertSeesPartners } from './rebate-identity';
import { RebateVisibilityService } from './rebate-visibility.service';

const READ = CustomPermission.ReadRebate.Permission;

@Resolver()
export class RebatePartnerCardResolver {
    constructor(
        private readonly cards: RebatePartnerCardService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(READ)
    async rebatePartnerCard(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerUuid: string },
    ): Promise<Record<string, unknown>> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        return this.cards.card(ctx, args.partnerUuid);
    }

    @Query()
    @Allow(READ)
    async rebateProgramPartnerCheck(
        @Ctx() ctx: RequestContext,
        @Args() args: { programUuid: string; partnerUuid: string },
    ): Promise<ProgramCheck> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        return this.cards.check(ctx, args.programUuid, args.partnerUuid);
    }
}
