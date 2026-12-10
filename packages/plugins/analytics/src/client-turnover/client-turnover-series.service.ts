import { Injectable } from '@nestjs/common';
import { Logger, RequestContext } from '@vendure/core';

import { loggerCtx } from '../types';
import { OrderSlicesClient } from '../order-slices/order-slices.client';
import { OrganizationSplitService, overGroups } from '../order-slices/organization-split.service';
import type { SliceTurnoverRow } from '../order-slices/order-slices.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { fillMonths, seriesWindow } from './client-turnover-series';
import type { TurnoverMonth } from './client-turnover-series';

// Not a viewer query: the caller has already checked the actor's right to the counterparty, so the analytics scope is not applied.
@Injectable()
export class ClientTurnoverSeriesService {
    constructor(
        private readonly client: OrderSlicesClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly organizations: OrganizationSplitService,
    ) {}

    // Null when analytics does not answer: an unavailable series is never shown as zeros.
    async forCounterparty(
        ctx: RequestContext,
        counterpartyErpId: string,
        currency: string,
        now: Date = new Date(),
    ): Promise<TurnoverMonth[] | null> {
        const { from, to, months } = seriesWindow(now);
        try {
            const groups = await this.organizations.groups(ctx, []);
            const rows = await overGroups(groups, organizationIds =>
                this.client.getOrderTurnoverBySlices({
                    basis: 'SALES',
                    from,
                    to,
                    granularity: 'MONTH',
                    timeZone: '',
                    organizationIds,
                    slices: [
                        {
                            sliceId: counterpartyErpId,
                            customerIds: [counterpartyErpId],
                            condition: {},
                        },
                    ],
                }),
            );
            const toCode = await this.currencies.resolver(
                ctx,
                rows.map(r => r.currency),
            );
            const coded: SliceTurnoverRow[] = rows.map(r => ({
                ...r,
                currency: toCode(r.currency),
            }));
            return fillMonths(months, coded, currency);
        } catch (error) {
            Logger.warn(`Client turnover series unavailable: ${String(error)}`, loggerCtx);
            return null;
        }
    }
}
