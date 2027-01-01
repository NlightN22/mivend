import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Logger, RequestContext } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { CustomPermission } from '@mivend/plugin-access-control';

import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import { loggerCtx } from '../types';
import { SalesConcentrationService, ROW_LIMIT } from './sales-concentration.service';
import type { SalesConcentrationCard } from './sales-concentration.service';
import { DEFAULT_CLASS_A_PERCENT, DEFAULT_CLASS_B_PERCENT } from './sales-concentration-settings';

interface ConcentrationArgs {
    from: Date;
    to: Date;
    timeZone?: string | null;
}

@Resolver()
export class SalesConcentrationResolver {
    constructor(
        private readonly service: SalesConcentrationService,
        private readonly scope: OrderAnalyticsScopeService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadAnalytics.Permission)
    async ownSalesConcentration(
        @Ctx() ctx: RequestContext,
        @Args('input') input: ConcentrationArgs,
    ): Promise<SalesConcentrationCard> {
        try {
            const begun = Date.now();
            const ids = await this.scope.visibleCustomerErpIds(ctx);
            if (Date.now() - begun > 1_000) {
                Logger.warn(`Sales concentration scope read ${Date.now() - begun} ms`, loggerCtx);
            }
            return await this.service.query(ctx, {
                counterpartyErpIds: ids ?? [],
                allCounterparties: ids === null,
                from: input.from,
                to: input.to,
                timeZone: input.timeZone,
            });
        } catch (error) {
            if (error instanceof QueryTooLargeError)
                return {
                    state: 'TOO_LARGE',
                    classAPercent: DEFAULT_CLASS_A_PERCENT,
                    classBPercent: DEFAULT_CLASS_B_PERCENT,
                    rowLimit: ROW_LIMIT,
                    currencies: [],
                    unresolvedCurrencies: [],
                };
            throw error;
        }
    }
}
