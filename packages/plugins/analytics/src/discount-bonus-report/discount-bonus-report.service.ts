import { Injectable } from '@nestjs/common';
import {
    ForbiddenError,
    Logger,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { In } from 'typeorm';
import { QueryTooLargeError } from 'shared';

import { GrossProfitClient } from '../gross-profit/gross-profit.client';
import { emptyGrossProfitFilters } from '../gross-profit/gross-profit.types';
import type { GrossProfitRequest, GrossProfitRow } from '../gross-profit/gross-profit.types';
import { resolveEntityFilters } from '../order-analytics/order-analytics-entity-filters';
import type { EntityNameFilter } from '../order-analytics/order-analytics-entity-filters';
import { resolveGroupFilters } from '../order-analytics/order-analytics-group-filters';
import type { GroupFilter } from '../order-analytics/order-analytics-group-filters';
import { OrderAnalyticsEntityNamesService } from '../order-analytics/order-analytics-entity-names.service';
import { OrderAnalyticsGroupsService } from '../order-analytics/order-analytics-groups.service';
import { OrderAnalyticsLabelsService } from '../order-analytics/order-analytics-labels.service';
import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import { MAX_FILTER_VALUES, OrderMetricsError } from '../order-analytics/order-metrics.types';
import { MAX_CALLS_PER_READ } from '../order-slices/order-slices.types';
import { OrganizationSplitService, chunkIds } from '../order-slices/organization-split.service';
import { loggerCtx } from '../types';
import type {
    DiscountBonusDimension,
    DiscountBonusResult,
    DiscountBonusState,
    DiscountsState,
} from './discount-bonus-report.types';
import { ReportCache } from './report-cache';
import { runBounded } from './report-parallel';
import { ReportPartnerPort } from './report-ports';
import { rawFigures, regroup, sortedRows, totalOf } from './report-rows';

export interface PartnerFilter {
    ids: string[];
    exclude?: boolean;
}

export interface DiscountBonusInput {
    from: Date;
    to: Date;
    dimension: DiscountBonusDimension;
    timeZone?: string | null;
    entityFilters?: EntityNameFilter[] | null;
    groupFilters?: GroupFilter[] | null;
    partnerFilters?: PartnerFilter[] | null;
}

const ENTITY_KINDS = ['CUSTOMER', 'MANUFACTURER'];
const GROUP_KINDS: GroupFilter['kind'][] = ['CUSTOMER_GROUP', 'MANUFACTURER_GROUP'];
const PARALLEL_CALLS = 4;
export const REPORT_BUDGET_MS = 3000;

const intersect = (lists: string[][]): string[] =>
    lists.reduce((left, right) => {
        const allowed = new Set(right);
        return left.filter(id => allowed.has(id));
    });

interface Cut {
    request: Omit<GrossProfitRequest, 'counterpartyIds' | 'granularity' | 'timeZone'>;
    customerParts: string[][];
    limited: boolean;
}

// Net revenue, retro bonus and discount from Analytics gross profit (never its profit or cost).
@Injectable()
export class DiscountBonusReportService {
    private readonly cache = new ReportCache<GrossProfitRow[]>();

    constructor(
        private readonly client: GrossProfitClient,
        private readonly scope: OrderAnalyticsScopeService,
        private readonly entityNames: OrderAnalyticsEntityNamesService,
        private readonly groups: OrderAnalyticsGroupsService,
        private readonly labels: OrderAnalyticsLabelsService,
        private readonly organizations: OrganizationSplitService,
        private readonly connection: TransactionalConnection,
        private readonly partnerPort: ReportPartnerPort,
    ) {}

    async query(ctx: RequestContext, input: DiscountBonusInput): Promise<DiscountBonusResult> {
        try {
            return await this.run(ctx, input);
        } catch (error) {
            return this.failure(error);
        }
    }

    private async run(
        ctx: RequestContext,
        input: DiscountBonusInput,
    ): Promise<DiscountBonusResult> {
        const usesPartners =
            input.dimension === 'PARTNER' || (input.partnerFilters ?? []).some(f => f.ids.length);
        if (
            usesPartners &&
            !ctx.userHasPermissions([CustomPermission.ReadPartners.Permission as never])
        ) {
            throw new ForbiddenError();
        }
        const cut = await this.cutFor(ctx, input);
        if (!cut) return this.empty('OK', false);
        const dimension = input.dimension === 'BRAND' ? 'MANUFACTURER' : 'COUNTERPARTY';
        const { rows, discountsState } = await this.fetchFigures(
            ctx,
            cut,
            dimension,
            input.timeZone ?? '',
        );
        const merged = rawFigures(rows, discountsState === 'OK');
        const byId =
            input.dimension === 'PARTNER'
                ? await this.byPartner(ctx, merged.byId)
                : { figures: merged.byId, names: new Map<string, string>() };
        const names =
            input.dimension === 'PARTNER'
                ? byId.names
                : await this.names(ctx, input.dimension, [...merged.byId.keys()]);
        return {
            state: 'OK',
            discountsState,
            rows: sortedRows(byId.figures, id => names.get(id) ?? '').map(row => ({
                ...row,
                withoutPartner: input.dimension === 'PARTNER' && row.dimensionId === '',
            })),
            total: totalOf(byId.figures),
            limitedToVisibleCustomers: cut.limited,
            otherCurrencyRows: merged.otherCurrencyRows,
            discountLinesUnknown: merged.discountLinesUnknown,
            timedOut: false,
        };
    }

    private empty(discountsState: DiscountsState, limited: boolean): DiscountBonusResult {
        return {
            state: 'OK',
            discountsState,
            rows: [],
            total: null,
            limitedToVisibleCustomers: limited,
            otherCurrencyRows: 0,
            discountLinesUnknown: 0,
            timedOut: false,
        };
    }

    // The customers a viewer may see, narrowed by every filter; null means the filters leave nothing.
    private async cutFor(ctx: RequestContext, input: DiscountBonusInput): Promise<Cut | null> {
        const filters = input.entityFilters ?? [];
        if (filters.some(f => !ENTITY_KINDS.includes(f.kind)))
            throw new UserInputError('This report cannot be filtered by this kind');
        const named = await resolveEntityFilters(ctx, this.entityNames, filters);
        const grouped = await resolveGroupFilters(
            ctx,
            this.groups,
            input.groupFilters ?? [],
            GROUP_KINDS,
        );
        const partners = await this.partnerMembers(ctx, input.partnerFilters ?? []);
        const visible = await this.scope.visibleCustomerErpIds(ctx);
        const limited = visible !== null;
        const wanted = [
            ...(named.customerIds.length ? [named.customerIds] : []),
            ...(partners.include ? [partners.include] : []),
            ...(visible ? [visible] : []),
        ];
        const customers = wanted.length ? intersect(wanted) : [];
        if (named.unmatched || grouped.unmatched || (wanted.length > 0 && customers.length === 0))
            return null;
        const parts = chunkIds(customers, MAX_FILTER_VALUES);
        return {
            limited,
            customerParts: parts.length ? parts : [[]],
            request: {
                ...emptyGrossProfitFilters(),
                from: input.from,
                to: input.to,
                dimension: 'COUNTERPARTY',
                manufacturerIds: named.manufacturerIds,
                excludeManufacturerIds: named.excludeManufacturerIds,
                manufacturerGroupIds: grouped.manufacturerGroupIds,
                excludeManufacturerGroupIds: grouped.excludeManufacturerGroupIds,
                counterpartyGroupIds: grouped.customerGroupIds,
                excludeCounterpartyGroupIds: grouped.excludeCustomerGroupIds,
                excludeCounterpartyIds: [...named.excludeCustomerIds, ...partners.exclude],
            },
        };
    }

    private async partnerMembers(
        ctx: RequestContext,
        filters: PartnerFilter[],
    ): Promise<{ include: string[] | null; exclude: string[] }> {
        const source = this.partnerPort.current();
        const exclude: string[] = [];
        let include: string[] | null = null;
        for (const filter of filters) {
            if (filter.ids.length === 0) continue;
            if (filter.ids.length > MAX_FILTER_VALUES)
                throw new QueryTooLargeError(MAX_FILTER_VALUES);
            const members = (await source?.membersOf(ctx, filter.ids)) ?? [];
            if (filter.exclude) exclude.push(...members);
            else include = include ? intersect([include, members]) : members;
        }
        return { include, exclude };
    }

    private async fetchFigures(
        ctx: RequestContext,
        cut: Cut,
        dimension: 'COUNTERPARTY' | 'MANUFACTURER',
        timeZone: string,
    ): Promise<{
        rows: GrossProfitRow[];
        discountsState: DiscountsState;
    }> {
        const orgGroups = await this.organizations.groups(ctx, []);
        const calls = cut.customerParts.flatMap(counterpartyIds =>
            orgGroups.map(organizationIds => ({ counterpartyIds, organizationIds })),
        );
        if (calls.length > MAX_CALLS_PER_READ) throw new QueryTooLargeError(MAX_CALLS_PER_READ);
        const deadline = Date.now() + REPORT_BUDGET_MS;
        const answers = await runBounded(calls, PARALLEL_CALLS, call => {
            const left = deadline - Date.now();
            if (left <= 0) throw new OrderMetricsError('TIMEOUT', 'The report budget ran out');
            const request: GrossProfitRequest = {
                ...cut.request,
                ...call,
                dimension,
                granularity: 'NONE',
                timeZone,
                includeDiscounts: true,
            };
            return this.cache.through(ReportCache.key(request), () =>
                this.client.getGrossProfit(request, left),
            );
        });
        const rows = answers.flat();
        // An analytics service older than the discount fields leaves them empty: no figure, never zero.
        const known = rows.length === 0 || rows.some(row => row.discount !== null);
        return { rows, discountsState: known ? 'OK' : 'NOT_CONFIGURED' };
    }

    private async byPartner(
        ctx: RequestContext,
        byCounterparty: Parameters<typeof regroup>[0],
    ): Promise<{ figures: ReturnType<typeof regroup>; names: Map<string, string> }> {
        const source = this.partnerPort.current();
        const found = (await source?.partnersOf(ctx, [...byCounterparty.keys()])) ?? new Map();
        const names = new Map<string, string>();
        for (const partner of found.values()) names.set(partner.id, partner.name);
        return {
            figures: regroup(byCounterparty, id => found.get(id)?.id ?? ''),
            names,
        };
    }

    private async names(
        ctx: RequestContext,
        dimension: DiscountBonusDimension,
        ids: string[],
    ): Promise<Map<string, string>> {
        if (dimension === 'COUNTERPARTY') return this.labels.labelsFor(ctx, 'COUNTERPARTY', ids);
        const named = ids.filter(Boolean);
        const brands = named.length
            ? ((await this.connection.getRepository(ctx, 'Manufacturer' as never).find({
                  where: { externalId: In(named) } as never,
                  take: named.length,
              })) as unknown as Array<{
                  externalId: string;
                  name: string;
              }>)
            : [];
        return new Map(brands.map(b => [b.externalId, b.name]));
    }

    private failure(error: unknown): DiscountBonusResult {
        const state = (value: DiscountBonusState): DiscountBonusResult => ({
            ...this.empty('NOT_CONFIGURED', false),
            state: value,
        });
        if (error instanceof QueryTooLargeError) return state('TOO_LARGE');
        if (error instanceof OrderMetricsError) {
            if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
            if (error.kind === 'NOT_CONFIGURED') return state('NOT_CONFIGURED');
            if (error.kind === 'TOO_LARGE') return state('TOO_LARGE');
            Logger.warn(`Discount and bonus report: ${error.message}`, loggerCtx);
            return { ...state('UNAVAILABLE'), timedOut: error.kind === 'TIMEOUT' };
        }
        throw error;
    }
}
