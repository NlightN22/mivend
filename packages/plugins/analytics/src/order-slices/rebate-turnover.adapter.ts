import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import {
    RebateFactPort,
    type AssortmentItemRef,
    type RebateFactSource,
    type RebateTurnover,
    type RebateTurnoverFilter,
} from '@mivend/plugin-rebate';
import { ctxQuery } from 'shared';

import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { OrderSlicesClient } from './order-slices.client';
import { itemSlices, packItemSlices } from './rebate-assortment-slices';
import { chunkIds } from './organization-split.service';
import {
    MAX_IDS_PER_CALL,
    MAX_SALES_CALLS_PER_READ,
    MAX_SALES_SLICES_PER_CALL,
} from './order-slices.types';
import type { TurnoverSlice } from './order-slices.types';

const MAX_LINKS = 1000;
const loggerCtx = 'RebateTurnoverAdapter';
const day = (value: string): Date => new Date(`${value}T00:00:00Z`);
const dayAfter = (value: string): Date => new Date(day(value).getTime() + 86_400_000);
const later = (a: string, b: string): string => (a > b ? a : b);
const earlier = (a: string, b: string): string => (a < b ? a : b);
const idCount = (filter?: RebateTurnoverFilter): number =>
    [...(filter?.include ?? []), ...(filter?.exclude ?? [])]
        .flatMap(c => Object.values(c) as string[][])
        .reduce((sum, ids) => sum + ids.length, 0);

interface LinkRow {
    counterpartyId: number;
    erpId: string;
    validFrom: string;
    validTo: string | null;
}

// Ends a link at the last counted day of its counterparty; one that ended before the interval is dropped.
const cutLinks = (links: LinkRow[], from: string, until?: Record<string, string>): LinkRow[] =>
    links.flatMap(link => {
        const cut = until?.[String(link.counterpartyId)];
        if (!cut) return [link];
        if (cut < from || cut < link.validFrom) return [];
        return [{ ...link, validTo: link.validTo ? earlier(link.validTo, cut) : cut }];
    });

// Shipped sales net of returns without VAT for the counterparties of a partner, each counted only for the dates it belonged to the partner.
@Injectable()
export class RebateTurnoverAdapter implements RebateFactSource, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: OrderSlicesClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly port: RebateFactPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async turnover(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        filter?: RebateTurnoverFilter,
    ): Promise<RebateTurnover | null> {
        const read = await this.links(ctx, partnerUuid, from, to, filter);
        if (!read) return null;
        const { links, organizationIds } = read;
        if (links.length === 0) return { amount: 0, dataDate: new Date() };
        const slices: TurnoverSlice[] = links.map((link, i) => ({
            sliceId: String(i),
            customerIds: [link.erpId],
            validFrom: day(later(link.validFrom, from)),
            validTo: dayAfter(link.validTo ? earlier(link.validTo, to) : to),
            ...(filter?.include.length ? { includeConditions: filter.include } : {}),
            ...(filter?.exclude.length ? { excludeConditions: filter.exclude } : {}),
        }));
        // Every slice repeats the condition ids, and one call carries a limited number of ids.
        const perCall = Math.floor(MAX_IDS_PER_CALL / (idCount(filter) + 1));
        if (perCall < 1) return null;
        const calls = chunkIds(
            slices.map(s => s.sliceId),
            Math.min(MAX_SALES_SLICES_PER_CALL, perCall),
        );
        if (calls.length > MAX_SALES_CALLS_PER_READ) return null;
        let minor = 0;
        try {
            for (const ids of calls) {
                const rows = await this.client.getOrderTurnoverBySlices({
                    basis: 'SALES',
                    from: day(from),
                    to: dayAfter(to),
                    granularity: 'NONE',
                    timeZone: '',
                    organizationIds,
                    slices: slices.filter(s => ids.includes(s.sliceId)),
                });
                const toCode = await this.currencies.resolver(
                    ctx,
                    rows.map(r => r.currency),
                );
                for (const row of rows) {
                    if (toCode(row.currency) === currency)
                        minor += Math.round(Number(row.productAmount) * 100);
                }
            }
        } catch (error) {
            return this.unknown(error);
        }
        return { amount: minor, dataDate: new Date() };
    }

    async boughtItems(
        ctx: RequestContext,
        partnerUuid: string,
        from: string,
        to: string,
        items: AssortmentItemRef[],
        filter?: RebateTurnoverFilter,
    ): Promise<boolean[] | null> {
        const read = await this.links(ctx, partnerUuid, from, to, filter);
        if (!read) return null;
        if (read.links.length === 0) return items.map(() => false);
        const windows = read.links.map(link => ({
            erpId: link.erpId,
            validFrom: day(later(link.validFrom, from)),
            validTo: dayAfter(link.validTo ? earlier(link.validTo, to) : to),
        }));
        const planned = itemSlices(windows, items, filter);
        const calls = packItemSlices(
            planned.map(p => p.slice),
            idCount(filter),
        );
        if (!calls) return null;
        const itemOf = new Map(planned.map(p => [p.slice.sliceId, p.item]));
        // Quantities have three fraction digits, summed as whole thousandths.
        const quantity = items.map(() => 0);
        try {
            for (const slices of calls) {
                const rows = await this.client.getOrderTurnoverBySlices({
                    basis: 'SALES',
                    from: day(from),
                    to: dayAfter(to),
                    granularity: 'NONE',
                    timeZone: '',
                    organizationIds: read.organizationIds,
                    slices,
                });
                for (const row of rows) {
                    const item = itemOf.get(row.sliceId);
                    if (item !== undefined) {
                        quantity[item] += Math.round(Number(row.productQuantity) * 1000);
                    }
                }
            }
        } catch (error) {
            return this.unknown(error);
        }
        return quantity.map(q => q > 0);
    }

    // The counterparties of the partner over the interval, cut by the document scope; null when there are too many.
    private async links(
        ctx: RequestContext,
        partnerUuid: string,
        from: string,
        to: string,
        filter?: RebateTurnoverFilter,
    ): Promise<{ links: LinkRow[]; organizationIds: string[] } | null> {
        const all = await ctxQuery<LinkRow[]>(
            this.connection,
            ctx,
            `SELECT pc."counterpartyId", c."erpId", pc."validFrom"::text, pc."validTo"::text
               FROM partner_counterparty pc
               JOIN partner p ON p.id = pc."partnerId"
               JOIN counterparty c ON c.id = pc."counterpartyId"
              WHERE p.uuid = $1 AND pc."validFrom" <= $3::date AND (pc."validTo" IS NULL OR pc."validTo" >= $2::date)
              LIMIT ${MAX_LINKS + 1}`,
            [partnerUuid, from, to],
        );
        if (all.length > MAX_LINKS) return null;
        const counted = filter?.counterpartyIds ? new Set(filter.counterpartyIds) : null;
        const links = cutLinks(
            counted ? all.filter(l => counted.has(Number(l.counterpartyId))) : all,
            from,
            filter?.countedUntil,
        );
        if (links.length === 0) return { links, organizationIds: [] };
        const organizations = await ctxQuery<Array<{ organizationId: string }>>(
            this.connection,
            ctx,
            `SELECT DISTINCT "organizationId" FROM contract WHERE "counterpartyId" = ANY($1::text[]) LIMIT 1000`,
            [links.map(l => String(l.counterpartyId))],
        );
        return { links, organizationIds: organizations.map(o => o.organizationId) };
    }

    private unknown(error: unknown): null {
        if (!(error instanceof OrderMetricsError)) throw error;
        Logger.warn(`${error.kind}: ${error.message}`, loggerCtx);
        return null;
    }
}
