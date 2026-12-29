import { Args, Query, Resolver } from '@nestjs/graphql';
import { CustomPermission } from '@mivend/plugin-access-control';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { PartnerReadService } from '@mivend/plugin-partners';
import {
    Allow,
    Ctx,
    CustomerService,
    ForbiddenError,
    ID,
    Permission,
    RequestContext,
} from '@vendure/core';

import { CreditSummary, CreditSummaryService } from '../credit-summary.service';

@Resolver()
export class CreditSummaryShopResolver {
    constructor(
        private readonly customers: CustomerService,
        private readonly counterparties: CounterpartyService,
        private readonly summaries: CreditSummaryService,
    ) {}

    @Query()
    @Allow(Permission.Owner)
    async myCreditSummary(@Ctx() ctx: RequestContext): Promise<CreditSummary | null> {
        if (!ctx.activeUserId) return null;
        const customer = await this.customers.findOneByUserId(ctx, ctx.activeUserId);
        const counterparty = customer
            ? await this.counterparties.getForCustomer(ctx, customer.id)
            : null;
        return counterparty ? this.summaries.forCounterparty(ctx, counterparty) : null;
    }
}

@Resolver()
export class CreditSummaryAdminResolver {
    constructor(
        private readonly partners: PartnerReadService,
        private readonly summaries: CreditSummaryService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    async partnerCreditSummary(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID },
    ): Promise<CreditSummary | null> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission]))
            throw new ForbiddenError();
        const partner = await this.partners.get(ctx, Number(args.partnerId));
        return partner ? this.summaries.forPartner(ctx, Number(partner.id)) : null;
    }
}
