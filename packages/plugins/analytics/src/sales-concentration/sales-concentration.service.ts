import { Injectable } from '@nestjs/common';
import { GlobalSettingsService, Logger, RequestContext, UserInputError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { CounterpartyService } from '@mivend/plugin-counterparty';

import { MAX_FILTER_VALUES, OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import type { SalesDimension, SalesMetricsRequest } from '../sales-analytics/sales-metrics.types';
import { ShortLivedCache } from '../sales-dynamics-card/sales-dynamics-card-cache';
import { loggerCtx } from '../types';
import { SalesConcentrationClient } from './sales-concentration.client';
import { resolveThresholds } from './sales-concentration-settings';
import { shapeCurrencies } from './sales-concentration-shape';
import type { ConcentrationCurrency } from './sales-concentration-shape';

export type SalesConcentrationState = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';

// The caller has already checked the viewer's scope; nothing here widens it.
export interface SalesConcentrationInput {
    counterpartyErpIds: string[];
    allCounterparties: boolean;
    from: Date;
    to: Date;
    timeZone?: string | null;
}

export interface SalesConcentrationCard {
    state: SalesConcentrationState;
    classAPercent: number;
    classBPercent: number;
    rowLimit: number;
    currencies: ConcentrationCurrency[];
    unresolvedCurrencies: string[];
}

export const ROW_LIMIT = 100;
const MAX_SETS = 10_000;
const DEADLINE_MS = 10_000;
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 200;
const NAME_CHUNK = 200;

@Injectable()
export class SalesConcentrationService {
    private readonly cache = new ShortLivedCache<SalesConcentrationCard>(
        CACHE_TTL_MS,
        CACHE_MAX_ENTRIES,
        card => card.state === 'OK',
    );

    constructor(
        private readonly client: SalesConcentrationClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly counterparties: CounterpartyService,
        private readonly settings: GlobalSettingsService,
    ) {}

    async query(
        ctx: RequestContext,
        input: SalesConcentrationInput,
    ): Promise<SalesConcentrationCard> {
        if (input.to <= input.from) throw new UserInputError('The period must not be empty');
        const thresholds = resolveThresholds(
            (await this.settings.getSettings(ctx)).customFields as Record<string, number | null>,
        );
        const key = ShortLivedCache.keyOf([
            input.allCounterparties,
            [...input.counterpartyErpIds].sort(),
            input.from,
            input.to,
            input.timeZone ?? '',
            thresholds,
            ROW_LIMIT,
        ]);
        return this.cache.get(key, () => this.compute(ctx, input, thresholds));
    }

    private async compute(
        ctx: RequestContext,
        input: SalesConcentrationInput,
        thresholds: { classAPercent: number; classBPercent: number },
    ): Promise<SalesConcentrationCard> {
        const base = { ...thresholds, rowLimit: ROW_LIMIT };
        const empty = { currencies: [], unresolvedCurrencies: [] };
        if (!input.allCounterparties && input.counterpartyErpIds.length === 0)
            return { state: 'OK', ...base, ...empty };
        try {
            const result = await this.client.getSalesConcentration(
                { query: this.request(input), ...thresholds, limit: ROW_LIMIT },
                DEADLINE_MS,
            );
            const toCode = await this.currencies.resolver(ctx, [
                ...result.totals.map(t => t.currency),
                ...result.unresolvedCurrencies,
            ]);
            const names = await this.names(
                ctx,
                result.rows.map(r => r.dimensionId),
            );
            return {
                state: 'OK',
                ...base,
                currencies: shapeCurrencies(result, names, toCode),
                unresolvedCurrencies: result.unresolvedCurrencies.filter(c => toCode(c) === c),
            };
        } catch (error) {
            return { ...this.failure(error), ...base, ...empty };
        }
    }

    private request(input: SalesConcentrationInput): SalesMetricsRequest {
        const ids = input.allCounterparties ? [] : input.counterpartyErpIds;
        if (ids.length > MAX_SETS) throw new QueryTooLargeError(MAX_SETS);
        const sets = ids.length > MAX_FILTER_VALUES;
        const dimension: SalesDimension = sets ? 'COUNTERPARTY_SET' : 'COUNTERPARTY';
        return {
            from: input.from,
            to: input.to,
            granularity: 'NONE',
            dimension,
            timeZone: input.timeZone ?? '',
            mainManagerOnly: false,
            counterpartyIds: sets ? [] : ids,
            counterpartySets: sets
                ? ids.map(id => ({ setId: id, counterpartyIds: [id] }))
                : undefined,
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

    // A counterparty the caller may not see is not named: the row stays unnamed.
    private async names(
        ctx: RequestContext,
        erpIds: string[],
    ): Promise<Map<string, { id: string; name: string }>> {
        const unique = [...new Set(erpIds)];
        const found = new Map<string, { id: string; name: string }>();
        for (let i = 0; i < unique.length; i += NAME_CHUNK) {
            const page = await this.counterparties.findVisiblePage(ctx, {
                erpIds: unique.slice(i, i + NAME_CHUNK),
                take: NAME_CHUNK,
            });
            for (const c of page.items)
                found.set(c.erpId, { id: String(c.id), name: c.shortName || c.legalName });
        }
        return found;
    }

    private failure(error: unknown): { state: SalesConcentrationState } {
        if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE' };
        if (error instanceof OrderMetricsError) {
            if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
            if (error.kind === 'NOT_CONFIGURED') return { state: 'NOT_CONFIGURED' };
            if (error.kind === 'TOO_LARGE') return { state: 'TOO_LARGE' };
            Logger.warn(`Sales concentration card: ${error.message}`, loggerCtx);
            return { state: 'UNAVAILABLE' };
        }
        throw error;
    }
}
