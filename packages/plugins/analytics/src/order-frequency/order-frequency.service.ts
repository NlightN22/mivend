import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, UserInputError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { CounterpartyService } from '@mivend/plugin-counterparty';

import { MAX_FILTER_VALUES, OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { ShortLivedCache } from '../sales-dynamics-card/sales-dynamics-card-cache';
import { loggerCtx } from '../types';
import { OrderFrequencyClient } from './order-frequency.client';
import { shapeFrequency } from './order-frequency-shape';
import type { FrequencyCustomer } from './order-frequency-shape';
import type { OrderFrequencyRequest } from './order-frequency.types';

export type OrderFrequencyState = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';

// The caller has already checked the viewer's scope; nothing here widens it.
export interface OrderFrequencyInput {
    counterpartyErpIds: string[];
    allCounterparties: boolean;
    from: Date;
    to: Date;
    timeZone?: string | null;
    limit?: number | null;
}

export interface OrderFrequencyCard {
    state: OrderFrequencyState;
    rowLimit: number;
    cut: boolean;
    customers: FrequencyCustomer[];
    unresolvedCurrencies: string[];
}

export const DEFAULT_ROW_LIMIT = 20;
export const MAX_ROW_LIMIT = 100;
const MAX_SETS = 10_000;
const DEADLINE_MS = 10_000;
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 200;
const NAME_CHUNK = 200;

@Injectable()
export class OrderFrequencyService {
    private readonly cache = new ShortLivedCache<OrderFrequencyCard>(
        CACHE_TTL_MS,
        CACHE_MAX_ENTRIES,
        card => card.state === 'OK',
    );

    constructor(
        private readonly client: OrderFrequencyClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async query(ctx: RequestContext, input: OrderFrequencyInput): Promise<OrderFrequencyCard> {
        if (input.to <= input.from) throw new UserInputError('The period must not be empty');
        const limit = Math.min(Math.max(input.limit ?? DEFAULT_ROW_LIMIT, 1), MAX_ROW_LIMIT);
        const key = ShortLivedCache.keyOf([
            input.allCounterparties,
            [...input.counterpartyErpIds].sort(),
            input.from,
            input.to,
            input.timeZone ?? '',
            limit,
        ]);
        return this.cache.get(key, () => this.compute(ctx, input, limit));
    }

    private async compute(
        ctx: RequestContext,
        input: OrderFrequencyInput,
        limit: number,
    ): Promise<OrderFrequencyCard> {
        const base = { rowLimit: limit, cut: false, customers: [], unresolvedCurrencies: [] };
        if (!input.allCounterparties && input.counterpartyErpIds.length === 0)
            return { state: 'OK', ...base };
        try {
            const rows = await this.client.getOrderFrequency(
                this.request(input, limit),
                DEADLINE_MS,
            );
            const toCode = await this.currencies.resolver(
                ctx,
                rows.map(r => r.currency),
            );
            const names = await this.names(ctx, [...new Set(rows.map(r => r.dimensionId))]);
            const shape = shapeFrequency(rows, limit, names, toCode);
            const unresolved = rows.map(r => r.currency).filter(c => toCode(c) === c);
            return {
                state: 'OK',
                rowLimit: limit,
                ...shape,
                unresolvedCurrencies: [...new Set(unresolved)],
            };
        } catch (error) {
            return { ...this.failure(error), ...base };
        }
    }

    // One row more than the tile shows tells whether the list is cut.
    private request(input: OrderFrequencyInput, limit: number): OrderFrequencyRequest {
        const ids = input.allCounterparties ? [] : input.counterpartyErpIds;
        if (ids.length > MAX_SETS) throw new QueryTooLargeError(MAX_SETS);
        const sets = ids.length > MAX_FILTER_VALUES;
        return {
            from: input.from,
            to: input.to,
            timeZone: input.timeZone ?? '',
            customerIds: sets ? [] : ids,
            counterpartySets: sets
                ? ids.map(id => ({ setId: id, counterpartyIds: [id] }))
                : undefined,
            limit: limit + 1,
        };
    }

    // A counterparty the caller may not see is not named: the row stays unnamed.
    private async names(
        ctx: RequestContext,
        erpIds: string[],
    ): Promise<Map<string, { id: string; name: string }>> {
        const found = new Map<string, { id: string; name: string }>();
        for (let i = 0; i < erpIds.length; i += NAME_CHUNK) {
            const page = await this.counterparties.findVisiblePage(ctx, {
                erpIds: erpIds.slice(i, i + NAME_CHUNK),
                take: NAME_CHUNK,
            });
            for (const c of page.items)
                found.set(c.erpId, { id: String(c.id), name: c.shortName || c.legalName });
        }
        return found;
    }

    private failure(error: unknown): { state: OrderFrequencyState } {
        if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE' };
        if (error instanceof OrderMetricsError) {
            if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
            if (error.kind === 'NOT_CONFIGURED') return { state: 'NOT_CONFIGURED' };
            if (error.kind === 'TOO_LARGE') return { state: 'TOO_LARGE' };
            Logger.warn(`Order frequency card: ${error.message}`, loggerCtx);
            return { state: 'UNAVAILABLE' };
        }
        throw error;
    }
}
