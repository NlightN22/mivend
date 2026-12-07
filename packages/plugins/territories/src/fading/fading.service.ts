import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CustomerBaseAnalyticsService, UNIT_STATES } from '@mivend/plugin-analytics';
import { QueryTooLargeError, clampSkip, clampTake } from 'shared';

import { FadingBaseService } from './fading-base.service';
import { FadingDetailsService } from './fading-details.service';
import { decimalToMinor, toUnitSort } from './fading-rules';
import type { FadingListDto, FadingListOptions } from './fading.types';

const businessTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

const empty = (outcome: FadingListDto['outcome'], scopeCustomers = 0): FadingListDto => ({
    outcome,
    items: [],
    totalItems: 0,
    stateCounts: [],
    scopeCustomers,
});

// The scope and the filters are applied to the id set before the analytics call; the page is exactly what the service returns.
@Injectable()
export class FadingService {
    constructor(
        private readonly base: FadingBaseService,
        private readonly details: FadingDetailsService,
        private readonly analytics: CustomerBaseAnalyticsService,
    ) {}

    async list(
        ctx: RequestContext,
        options: FadingListOptions | null | undefined,
    ): Promise<FadingListDto> {
        const asked = options ?? {};
        const sort = toUnitSort(asked.sort);
        let ids: string[];
        try {
            ids = await this.base.customerErpIds(ctx, asked);
        } catch (error) {
            if (error instanceof QueryTooLargeError) return empty('TOO_LARGE');
            throw error;
        }
        const result = await this.analytics.listUnits({
            counterpartyErpIds: ids,
            states: asked.states ?? [],
            sort,
            skip: clampSkip(asked.skip ?? undefined),
            take: clampTake(asked.take ?? undefined),
            timeZone: businessTimeZone(),
        });
        if (result.outcome !== 'OK') return empty(result.outcome, ids.length);
        const named = await this.details.forCustomers(
            ctx,
            result.rows.map(row => row.unitId),
        );
        return {
            outcome: 'OK',
            totalItems: result.totalItems,
            scopeCustomers: ids.length,
            stateCounts: UNIT_STATES.map(state => ({
                state,
                customers: result.stateCounts[state],
            })),
            items: result.rows.map(row => {
                const info = named.get(row.unitId);
                return {
                    counterpartyId: info?.counterpartyId ?? null,
                    counterpartyName: info?.name ?? row.unitId,
                    territoryNames: info?.territoryNames ?? [],
                    responsibleNames: info?.responsibleNames ?? [],
                    lastShipmentDate: row.lastShipmentDate,
                    daysSinceLast: row.daysSinceLast,
                    medianGapDays: row.medianGapDays === null ? null : Number(row.medianGapDays),
                    cycleDays: row.cycleDays,
                    cycleBasis: row.cycleBasis,
                    shipmentDays: row.shipmentDays,
                    amount: decimalToMinor(row.amount),
                    state: row.state,
                };
            }),
        };
    }
}
