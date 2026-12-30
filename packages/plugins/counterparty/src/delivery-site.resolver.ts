import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CounterpartyService } from './counterparty.service';
import { PartnerSiteService, type PartnerSite } from './partner-site.service';
import { TradingPointService } from './trading-point.service';

const view = (s: PartnerSite): Record<string, unknown> => ({
    point: s.point,
    counterpartyId: s.counterpartyId,
    counterpartyName: s.counterpartyName,
    own: s.own,
});

@Resolver('Query')
export class MyDeliverySitesResolver {
    constructor(
        private readonly sites: PartnerSiteService,
        private readonly tradingPoints: TradingPointService,
    ) {}

    @Query()
    async myDeliverySites(@Ctx() ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        const counterpartyId = await this.tradingPoints.getCounterpartyIdForUser(ctx);
        if (!counterpartyId) return [];
        return (await this.sites.findForCounterparty(ctx, counterpartyId)).map(view);
    }
}

@Resolver('Query')
export class DeliverySitesAdminResolver {
    constructor(
        private readonly sites: PartnerSiteService,
        private readonly counterparties: CounterpartyService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async deliverySites(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string },
    ): Promise<Array<Record<string, unknown>>> {
        if (!(await this.counterparties.findOneVisible(ctx, args.counterpartyId))) return [];
        return (await this.sites.findForCounterparty(ctx, args.counterpartyId)).map(view);
    }
}
