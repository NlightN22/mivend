import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { ContractService } from '@mivend/plugin-counterparty';

import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import { SalesDynamicsCardService } from './sales-dynamics-card.service';
import type { SalesDynamicsCard } from './sales-dynamics-card.service';
import { toGraphqlCard } from './sales-dynamics-card-graphql';

interface CardArgs {
    from: Date;
    to: Date;
    brandNames?: string[] | null;
    timeZone?: string | null;
}

const EMPTY_CARD = (args: CardArgs): SalesDynamicsCard => ({
    state: 'OK',
    months: [],
    lineBasis: (args.brandNames?.length ?? 0) > 0,
    currencies: [],
    unresolvedCurrencies: [],
});

@Resolver()
export class SalesDynamicsCardResolver {
    constructor(
        private readonly service: SalesDynamicsCardService,
        private readonly scope: OrderAnalyticsScopeService,
        private readonly contracts: ContractService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    async counterpartySalesDynamics(
        @Ctx() ctx: RequestContext,
        @Args('counterpartyId') counterpartyId: ID,
        @Args('input') input: CardArgs,
    ): Promise<unknown> {
        const erpId = await this.scope.customerErpIdFor(ctx, String(counterpartyId));
        return toGraphqlCard(erpId ? await this.read(ctx, input, [erpId], []) : EMPTY_CARD(input));
    }

    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    async contractSalesDynamics(
        @Ctx() ctx: RequestContext,
        @Args('contractId') contractId: ID,
        @Args('input') input: CardArgs,
    ): Promise<unknown> {
        const contract = await this.contracts.findById(ctx, contractId);
        const customer = contract
            ? await this.scope.customerErpIdFor(ctx, String(contract.counterpartyId))
            : null;
        return toGraphqlCard(
            contract?.erpId && customer
                ? await this.read(ctx, input, [customer], [contract.erpId])
                : EMPTY_CARD(input),
        );
    }

    private read(
        ctx: RequestContext,
        input: CardArgs,
        counterpartyErpIds: string[],
        contractErpIds: string[],
    ): Promise<SalesDynamicsCard> {
        return this.service.query(ctx, {
            counterpartyErpIds,
            contractErpIds,
            from: input.from,
            to: input.to,
            brandNames: input.brandNames ?? [],
            timeZone: input.timeZone,
        });
    }
}
