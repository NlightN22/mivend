import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, UserInputError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { SalesMetricsClient } from '../sales-analytics/sales-metrics.client';
import type { SalesMetricsRequest } from '../sales-analytics/sales-metrics.types';
import { monthWindow } from '../sales-dynamics-card/sales-dynamics-card';
import { ShortLivedCache } from '../sales-dynamics-card/sales-dynamics-card-cache';
import { loggerCtx } from '../types';
import {
    monthlyRows,
    rankByCurrency,
    restrictToVisible,
    type TopSetsCurrency,
} from './sales-top-sets-rules';

export type SalesTopSetsState = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';

// Each set is a group of counterparties ranked as one unit (a partner); the caller names the sets it may show.
export interface SalesTopSetsInput {
    sets: Array<{ setId: string; counterpartyErpIds: string[] }>;
    from: Date;
    to: Date;
    timeZone?: string | null;
}

export interface SalesTopSetsCard {
    state: SalesTopSetsState;
    months: string[];
    currencies: TopSetsCurrency[];
    unresolvedCurrencies: string[];
    // Some counterparties of a set are outside the viewer's visibility and are not counted.
    partiallyVisible: boolean;
}

export const TOP_SETS = 5;
const MAX_SETS = 10_000;
const MAX_MEMBERS = 50_000;
const DEADLINE_MS = 10_000;
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 200;

@Injectable()
export class SalesTopSetsService {
    private readonly cache = new ShortLivedCache<SalesTopSetsCard>(
        CACHE_TTL_MS,
        CACHE_MAX_ENTRIES,
        card => card.state === 'OK',
    );

    constructor(
        private readonly client: SalesMetricsClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly scope: OrderAnalyticsScopeService,
    ) {}

    async query(ctx: RequestContext, input: SalesTopSetsInput): Promise<SalesTopSetsCard> {
        const months = monthWindow(input.from, input.to);
        if (!months) throw new UserInputError('The period must be whole calendar months');
        const base = { months, currencies: [], unresolvedCurrencies: [], partiallyVisible: false };
        try {
            const { sets, partial } = restrictToVisible(
                input.sets,
                await this.scope.visibleCustomerErpIds(ctx),
            );
            if (
                sets.length > MAX_SETS ||
                sets.reduce((n, s) => n + s.counterpartyIds.length, 0) > MAX_MEMBERS
            )
                throw new QueryTooLargeError(MAX_SETS);
            if (sets.length === 0) return { state: 'OK', ...base, partiallyVisible: partial };
            const key = ShortLivedCache.keyOf([sets, input.from, input.to, input.timeZone ?? '']);
            const card = await this.cache.get(key, () => this.compute(ctx, input, months, sets));
            return { ...card, partiallyVisible: partial };
        } catch (error) {
            if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE', ...base };
            if (error instanceof OrderMetricsError) {
                if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
                if (error.kind === 'NOT_CONFIGURED') return { state: 'NOT_CONFIGURED', ...base };
                if (error.kind === 'TOO_LARGE') return { state: 'TOO_LARGE', ...base };
                Logger.warn(`Top partners card: ${error.message}`, loggerCtx);
                return { state: 'UNAVAILABLE', ...base };
            }
            throw error;
        }
    }

    private async compute(
        ctx: RequestContext,
        input: SalesTopSetsInput,
        months: string[],
        sets: Array<{ setId: string; counterpartyIds: string[] }>,
    ): Promise<SalesTopSetsCard> {
        const whole = await this.client.getSalesTurnover(
            this.request(input, sets, 'NONE'),
            DEADLINE_MS,
        );
        const toCode = await this.currencies.resolver(ctx, [
            ...whole.rows.map(r => r.currency),
            ...whole.unresolvedCurrencies,
        ]);
        const ranked = rankByCurrency(whole.rows, toCode, TOP_SETS);
        const chosen = new Set([...ranked.values()].flatMap(r => r.top.map(t => t.setId)));
        const monthly =
            chosen.size === 0
                ? { rows: [] }
                : await this.client.getSalesTurnover(
                      this.request(
                          input,
                          sets.filter(s => chosen.has(s.setId)),
                          'MONTH',
                      ),
                      DEADLINE_MS,
                  );
        const currencies = [...ranked.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([currency, entry]) => ({
                currency,
                totalAmount: entry.total,
                rankedCount: entry.ranked,
                rows: monthlyRows(months, monthly.rows, toCode, currency, entry.top),
            }));
        return {
            state: 'OK',
            months,
            currencies,
            unresolvedCurrencies: whole.unresolvedCurrencies.filter(c => toCode(c) === c),
            partiallyVisible: false,
        };
    }

    private request(
        input: SalesTopSetsInput,
        sets: Array<{ setId: string; counterpartyIds: string[] }>,
        granularity: 'NONE' | 'MONTH',
    ): SalesMetricsRequest {
        return {
            from: input.from,
            to: input.to,
            granularity,
            dimension: 'COUNTERPARTY_SET',
            timeZone: input.timeZone ?? '',
            mainManagerOnly: false,
            counterpartyIds: [],
            counterpartySets: sets,
            organizationIds: [],
            contractIds: [],
            counterpartyManagerIds: [],
            excludeCounterpartyIds: [],
            excludeOrganizationIds: [],
            excludeContractIds: [],
            excludeCounterpartyManagerIds: [],
            counterpartyGroupIds: [],
            excludeCounterpartyGroupIds: [],
            manufacturerIds: [],
        };
    }
}
