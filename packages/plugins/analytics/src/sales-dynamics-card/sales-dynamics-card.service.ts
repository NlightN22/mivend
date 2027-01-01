import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, UserInputError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

import { OrderAnalyticsEntityNamesService } from '../order-analytics/order-analytics-entity-names.service';
import { MAX_FILTER_VALUES, OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { SalesMetricsClient } from '../sales-analytics/sales-metrics.client';
import type {
    SalesDimension,
    SalesDynamics,
    SalesMetricsRequest,
    SalesTurnover,
} from '../sales-analytics/sales-metrics.types';
import { loggerCtx } from '../types';
import { buildCurrencies, monthWindow } from './sales-dynamics-card';
import { ShortLivedCache } from './sales-dynamics-card-cache';
import { DAY_ONE_TILE, monthToDate, monthToDateTiles } from './sales-dynamics-card-window';
import type { MonthToDate } from './sales-dynamics-card-window';
import type { CardCurrency, CardTile } from './sales-dynamics-card';

export type SalesDynamicsCardState = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';

// The caller has already checked the viewer's right to every id; nothing here widens that scope.
export interface SalesDynamicsCardInput {
    counterpartyErpIds: string[];
    contractErpIds: string[];
    from: Date;
    to: Date;
    // Brand names to split by (whole names, at most 50); empty means one total series.
    brandNames: string[];
    timeZone?: string | null;
    // Every customer is visible to the caller: no counterparty filter at all.
    allCounterparties?: boolean;
}

export interface SalesDynamicsCard {
    state: SalesDynamicsCardState;
    months: string[];
    // True with a brand split: the chart shows line revenue without VAT; the tile stays the document total.
    lineBasis: boolean;
    currencies: CardCurrency[];
    unresolvedCurrencies: string[];
}

const MAX_BRANDS = 50;
const PER_BRAND_LIMIT = 200;
const MAX_COUNTERPARTY_SET = 10_000;
const EMPTY = { currencies: [], unresolvedCurrencies: [] };
// A card waits for analytics at most this long, then answers the unavailable notice instead of an endless skeleton.
const CARD_DEADLINE_MS = 10_000;
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 200;
interface TileRead {
    dynamics: SalesDynamics['rows'];
    tiles: Map<string, CardTile>;
    currencies: string[];
    dayOne?: boolean;
}
const EMPTY_TILE: TileRead = { dynamics: [], tiles: new Map(), currencies: [] };

@Injectable()
export class SalesDynamicsCardService {
    private readonly cache = new ShortLivedCache<SalesDynamicsCard>(
        CACHE_TTL_MS,
        CACHE_MAX_ENTRIES,
        card => card.state === 'OK',
    );

    clock: () => Date = () => new Date();

    constructor(
        private readonly client: SalesMetricsClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly entityNames: OrderAnalyticsEntityNamesService,
    ) {}

    query(ctx: RequestContext, input: SalesDynamicsCardInput): Promise<SalesDynamicsCard> {
        const key = ShortLivedCache.keyOf([
            input.allCounterparties === true,
            [...input.counterpartyErpIds].sort(),
            [...input.contractErpIds].sort(),
            input.from,
            input.to,
            input.brandNames,
            input.timeZone ?? '',
            this.tileDays(input),
        ]);
        return this.cache.get(key, () => this.compute(ctx, input));
    }

    private tileDays(input: SalesDynamicsCardInput): number {
        const last = new Date(Date.UTC(input.to.getUTCFullYear(), input.to.getUTCMonth() - 1, 1));
        return monthToDate(last.toISOString().slice(0, 10), this.clock())?.days ?? -1;
    }

    private async compute(
        ctx: RequestContext,
        input: SalesDynamicsCardInput,
    ): Promise<SalesDynamicsCard> {
        const started = Date.now();
        const months = monthWindow(input.from, input.to);
        if (!months) throw new UserInputError('The period must be whole calendar months');
        const base = { months, lineBasis: input.brandNames.length > 0 };
        try {
            if (
                !input.allCounterparties &&
                input.counterpartyErpIds.length === 0 &&
                input.contractErpIds.length === 0
            )
                return { state: 'OK', ...base, ...EMPTY };
            const brands = await this.brands(ctx, input.brandNames);
            if (input.brandNames.length > 0 && brands.length === 0)
                return { state: 'OK', ...base, ...EMPTY };
            const request = this.request(
                input,
                brands.map(b => b.id),
            );
            // One monthly read covers the window (24 months); the tile is the last month, month-to-date while it is incomplete.
            const lastMonth = months[months.length - 1];
            const window = monthToDate(lastMonth, this.clock());
            const [turnover, dynamics] = await Promise.allSettled([
                this.timed('turnover', started, () =>
                    this.client.getSalesTurnover(
                        { ...request, granularity: 'MONTH' },
                        CARD_DEADLINE_MS,
                    ),
                ),
                window?.days === 0
                    ? Promise.resolve({ ...EMPTY_TILE, dayOne: true })
                    : window
                      ? this.monthToDateTiles(input, window, started)
                      : this.timed('dynamics', started, async () =>
                            this.wholeMonthTile(
                                await this.client.getSalesDynamics(
                                    {
                                        ...this.request(input, []),
                                        from: new Date(`${lastMonth}T00:00:00Z`),
                                        granularity: 'NONE',
                                    },
                                    CARD_DEADLINE_MS,
                                ),
                            ),
                        ),
            ]);
            // The chart needs the monthly series; the tile is optional, its failure must not blank the card.
            if (turnover.status === 'rejected') throw turnover.reason;
            return {
                state: 'OK',
                ...base,
                ...(await this.shape(
                    ctx,
                    months,
                    turnover.value,
                    dynamics.status === 'fulfilled' ? dynamics.value : EMPTY_TILE,
                    brands,
                )),
            };
        } catch (error) {
            return { ...this.failure(error), ...base, ...EMPTY };
        }
    }

    private wholeMonthTile(read: SalesDynamics): TileRead {
        return {
            dynamics: read.rows,
            tiles: new Map(),
            currencies: read.rows.map(r => r.currency),
        };
    }

    private async monthToDateTiles(
        input: SalesDynamicsCardInput,
        window: MonthToDate,
        started: number,
    ): Promise<TileRead> {
        const read = (name: string, range: { from: Date; to: Date }): Promise<SalesTurnover> =>
            this.timed(name, started, () =>
                this.client.getSalesTurnover(
                    { ...this.request(input, []), ...range, granularity: 'NONE' },
                    CARD_DEADLINE_MS,
                ),
            );
        const [current, previous, yearAgo] = await Promise.all([
            read('tile-current', window.current),
            read('tile-previous', window.previous),
            read('tile-year-ago', window.yearAgo),
        ]);
        return {
            dynamics: [],
            tiles: monthToDateTiles(window, current.rows, previous.rows, yearAgo.rows),
            currencies: [current, previous, yearAgo].flatMap(t => t.rows.map(r => r.currency)),
        };
    }

    private async timed<R>(name: string, started: number, run: () => Promise<R>): Promise<R> {
        const begun = Date.now();
        try {
            return await run();
        } finally {
            const took = Date.now() - begun;
            if (took > 1_000) {
                Logger.warn(
                    `Sales dynamics card ${name} call ${took} ms (card ${Date.now() - started} ms)`,
                    loggerCtx,
                );
            }
        }
    }

    private async brands(
        ctx: RequestContext,
        names: string[],
    ): Promise<Array<{ id: string; name: string }>> {
        if (names.length > MAX_BRANDS) throw new QueryTooLargeError(MAX_BRANDS);
        const wanted = names.map(n => n.trim()).filter(Boolean);
        const rows = await this.entityNames.findManufacturersByExactNames(
            ctx,
            wanted,
            PER_BRAND_LIMIT * Math.max(wanted.length, 1) + 1,
        );
        if (rows.length > PER_BRAND_LIMIT * wanted.length)
            throw new QueryTooLargeError(PER_BRAND_LIMIT);
        return wanted.flatMap(name =>
            rows
                .filter(r => r.name.toLowerCase() === name.toLowerCase())
                .map(r => ({ id: r.erpId, name })),
        );
    }

    private request(input: SalesDynamicsCardInput, brandIds: string[]): SalesMetricsRequest {
        const many = input.counterpartyErpIds.length > MAX_FILTER_VALUES;
        if (many && brandIds.length > 0) throw new QueryTooLargeError(MAX_FILTER_VALUES);
        if (input.counterpartyErpIds.length > MAX_COUNTERPARTY_SET)
            throw new QueryTooLargeError(MAX_COUNTERPARTY_SET);
        const dimension: SalesDimension = brandIds.length
            ? 'MANUFACTURER'
            : many
              ? 'COUNTERPARTY_SET'
              : 'NONE';
        return {
            from: input.from,
            to: input.to,
            granularity: 'MONTH',
            dimension,
            timeZone: input.timeZone ?? '',
            mainManagerOnly: false,
            counterpartyIds: many ? [] : input.counterpartyErpIds,
            counterpartySets: many
                ? [{ setId: 'card', counterpartyIds: input.counterpartyErpIds }]
                : undefined,
            organizationIds: [],
            contractIds: input.contractErpIds,
            counterpartyManagerIds: [],
            excludeCounterpartyIds: [],
            excludeOrganizationIds: [],
            excludeContractIds: [],
            excludeCounterpartyManagerIds: [],
            counterpartyGroupIds: [],
            excludeCounterpartyGroupIds: [],
            manufacturerIds: brandIds,
        };
    }

    private async shape(
        ctx: RequestContext,
        months: string[],
        turnover: SalesTurnover,
        tile: TileRead,
        brands: Array<{ id: string; name: string }>,
    ): Promise<Pick<SalesDynamicsCard, 'currencies' | 'unresolvedCurrencies'>> {
        const toCode = await this.currencies.resolver(ctx, [
            ...turnover.rows.map(r => r.currency),
            ...tile.currencies,
            ...turnover.unresolvedCurrencies,
        ]);
        const names = new Map(brands.map(b => [b.id, b.name]));
        const built = buildCurrencies(
            months,
            turnover.rows.map(r => ({ ...r, currency: toCode(r.currency) })),
            id => names.get(id) ?? id,
            tile.dynamics.map(r => ({ ...r, currency: toCode(r.currency) })),
            new Map([...tile.tiles].map(([c, t]) => [toCode(c), t])),
        );
        return {
            currencies: tile.dayOne ? built.map(c => ({ ...c, tile: DAY_ONE_TILE })) : built,
            unresolvedCurrencies: turnover.unresolvedCurrencies.filter(c => toCode(c) === c),
        };
    }

    private failure(error: unknown): { state: SalesDynamicsCardState } {
        if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE' };
        if (error instanceof OrderMetricsError) {
            if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
            if (error.kind === 'NOT_CONFIGURED') return { state: 'NOT_CONFIGURED' };
            if (error.kind === 'TOO_LARGE') return { state: 'TOO_LARGE' };
            Logger.warn(`Sales dynamics card: ${error.message}`, loggerCtx);
            return { state: 'UNAVAILABLE' };
        }
        throw error;
    }
}
