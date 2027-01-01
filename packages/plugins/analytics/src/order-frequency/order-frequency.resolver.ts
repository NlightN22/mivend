import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { CustomPermission } from '@mivend/plugin-access-control';

import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import { DEFAULT_ROW_LIMIT, OrderFrequencyService } from './order-frequency.service';
import type { OrderFrequencyCard } from './order-frequency.service';

interface OrderFrequencyArgs {
    from: Date;
    to: Date;
    timeZone?: string | null;
    limit?: number | null;
}

@Resolver()
export class OrderFrequencyResolver {
    constructor(
        private readonly service: OrderFrequencyService,
        private readonly scope: OrderAnalyticsScopeService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    async ownOrderFrequency(
        @Ctx() ctx: RequestContext,
        @Args('input') input: OrderFrequencyArgs,
    ): Promise<OrderFrequencyCard> {
        try {
            const ids = await this.scope.visibleCustomerErpIds(ctx);
            return await this.service.query(ctx, {
                counterpartyErpIds: ids ?? [],
                allCounterparties: ids === null,
                from: input.from,
                to: input.to,
                timeZone: input.timeZone,
                limit: input.limit,
            });
        } catch (error) {
            if (error instanceof QueryTooLargeError)
                return {
                    state: 'TOO_LARGE',
                    rowLimit: input.limit ?? DEFAULT_ROW_LIMIT,
                    cut: false,
                    customers: [],
                    unresolvedCurrencies: [],
                };
            throw error;
        }
    }
}
