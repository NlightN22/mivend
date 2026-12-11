import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import { TradingPointService } from '@mivend/plugin-counterparty';

import { ClientReturnsService } from './client-returns.service';

interface ClientReturnItem {
    id: string;
    number: string;
    issueDate: Date | null;
    amount: number | null;
    currencyCode: string | null;
    orderCode: string | null;
}

@Resolver()
export class ClientReturnsResolver {
    constructor(
        private readonly returns: ClientReturnsService,
        private readonly tradingPoints: TradingPointService,
    ) {}

    @Query()
    @Allow(Permission.Owner)
    async myReturns(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: { take?: number | null; skip?: number | null } },
    ): Promise<{ items: ClientReturnItem[]; totalItems: number }> {
        const counterpartyId = await this.tradingPoints.getCounterpartyIdForUser(ctx);
        if (!counterpartyId) return { items: [], totalItems: 0 };
        const page = await this.returns.forCounterparty(ctx, counterpartyId, args.options);
        return {
            totalItems: page.totalItems,
            items: page.items.map(r => ({
                id: r.id,
                number: r.number,
                issueDate: r.date,
                amount: r.amountMinor,
                currencyCode: r.currency,
                orderCode: r.orderCode,
            })),
        };
    }
}
