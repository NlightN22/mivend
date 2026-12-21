import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import {
    RebateSalesLinesPort,
    type RebateSalesLinesSource,
    type SalesLine,
    type SalesLinesQuery,
} from '@mivend/plugin-rebate';
import { ctxQuery } from 'shared';

import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { decimalToUnits } from './sales-lines-decimal';
import { SalesLinesClient } from './sales-lines.client';
import type { SalesLineRow } from './sales-lines.client';

const MAX_LINKS = 1000;
const MAX_WINDOWS = 50;
const MAX_PAGES = 60;
const MAX_IDS_PER_LIST = 1000;
const MAX_IDS_PER_SET = 10_000;
const loggerCtx = 'SalesLinesAdapter';
const day = (value: string): Date => new Date(`${value}T00:00:00Z`);
const dayAfter = (value: string): Date => new Date(day(value).getTime() + 86_400_000);
const later = (a: string, b: string): string => (a > b ? a : b);
const earlier = (a: string, b: string): string => (a < b ? a : b);
const isoDay = (date: Date | null): string => (date ? date.toISOString().slice(0, 10) : '');

interface LinkRow {
    counterpartyId: number;
    erpId: string;
    validFrom: string;
    validTo: string | null;
}

// Realization and return lines of a partner's counterparties, each counted only for the dates it belonged to the partner.
@Injectable()
export class SalesLinesAdapter implements RebateSalesLinesSource, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: SalesLinesClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly port: RebateSalesLinesPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async fetch(ctx: RequestContext, query: SalesLinesQuery): Promise<SalesLine[] | null> {
        const condition = query.condition;
        for (const list of [
            condition?.productIds,
            condition?.manufacturerIds,
            condition?.productCategoryIds,
        ])
            if ((list?.length ?? 0) > MAX_IDS_PER_LIST) return null;
        const links = await this.links(ctx, query);
        if (!links) return null;
        if (links.length === 0) return [];
        const organizations = await ctxQuery<Array<{ organizationId: string }>>(
            this.connection,
            ctx,
            `SELECT DISTINCT "organizationId" FROM contract WHERE "counterpartyId" = ANY($1::text[]) LIMIT 1000`,
            [links.map(l => String(l.counterpartyId))],
        );
        const windows = new Map<string, { from: string; to: string; ids: string[] }>();
        for (const link of links) {
            const from = later(link.validFrom, query.from);
            const cut = query.countedUntil?.[String(link.counterpartyId)];
            const linked = link.validTo ? earlier(link.validTo, query.to) : query.to;
            const to = cut ? earlier(cut, linked) : linked;
            if (to < from) continue;
            const w = windows.get(`${from}|${to}`) ?? { from, to, ids: [] };
            w.ids.push(link.erpId);
            windows.set(`${from}|${to}`, w);
        }
        if (windows.size > MAX_WINDOWS) return null;
        const out: SalesLine[] = [];
        try {
            for (const w of windows.values()) {
                for (let i = 0; i < w.ids.length; i += MAX_IDS_PER_SET) {
                    const rows = await this.pages(
                        query,
                        w,
                        w.ids.slice(i, i + MAX_IDS_PER_SET),
                        organizations.map(o => o.organizationId),
                    );
                    const toCode = await this.currencies.resolver(
                        ctx,
                        rows.map(r => r.currency),
                    );
                    for (const row of rows) {
                        const line = this.toLine(row, toCode(row.currency), query.currency);
                        if (line && line.documentDate >= w.from && line.documentDate <= w.to)
                            out.push(line);
                    }
                }
            }
        } catch (error) {
            if (error instanceof OrderMetricsError) {
                Logger.warn(`${error.kind}: ${error.message}`, loggerCtx);
                return null;
            }
            throw error;
        }
        return out;
    }

    private async links(ctx: RequestContext, query: SalesLinesQuery): Promise<LinkRow[] | null> {
        const all = await ctxQuery<LinkRow[]>(
            this.connection,
            ctx,
            `SELECT pc."counterpartyId", c."erpId", pc."validFrom"::text, pc."validTo"::text
               FROM partner_counterparty pc
               JOIN partner p ON p.id = pc."partnerId"
               JOIN counterparty c ON c.id = pc."counterpartyId"
              WHERE p.uuid = $1 AND pc."validFrom" <= $3::date AND (pc."validTo" IS NULL OR pc."validTo" >= $2::date)
              LIMIT ${MAX_LINKS + 1}`,
            [query.partnerUuid, query.from, query.to],
        );
        if (all.length > MAX_LINKS) return null;
        const counted = query.counterpartyIds ? new Set(query.counterpartyIds) : null;
        return counted ? all.filter(l => counted.has(Number(l.counterpartyId))) : all;
    }

    private async pages(
        query: SalesLinesQuery,
        window: { from: string; to: string },
        ids: string[],
        organizationIds: string[],
    ): Promise<SalesLineRow[]> {
        const rows: SalesLineRow[] = [];
        let pageToken = '';
        for (let page = 0; page < MAX_PAGES; page++) {
            const result = await this.client.listSalesLines({
                ...(query.documentIds?.length
                    ? {}
                    : { from: day(window.from), to: dayAfter(window.to) }),
                counterpartySets: [{ setId: 'partner', counterpartyIds: ids }],
                productIds: query.condition?.productIds ?? [],
                manufacturerIds: query.condition?.manufacturerIds ?? [],
                productCategoryIds: query.condition?.productCategoryIds ?? [],
                organizationIds,
                documentIds: query.documentIds ?? [],
                pageToken,
            });
            rows.push(...result.lines);
            if (!result.nextPageToken) return rows;
            pageToken = result.nextPageToken;
        }
        throw new OrderMetricsError('TOO_LARGE', 'sales lines exceed the page budget');
    }

    // A row without an amount is not counted, as the turnover does not count it.
    private toLine(row: SalesLineRow, code: string, currency: string): SalesLine | null {
        if (code !== currency || row.amountUnknown || !row.documentDate) return null;
        const baseAmount = decimalToUnits(row.amount, 2);
        if (baseAmount === null) return null;
        return {
            documentId: row.documentId,
            documentType: row.documentType === 'RETURN' ? 'return' : 'sale',
            documentDate: isoDay(row.documentDate),
            documentNumber: row.documentNumber || null,
            baseDocumentId: row.baseDocumentId || null,
            productErpId: row.productId,
            quantity: row.quantityUnknown ? null : decimalToUnits(row.quantity, 3),
            baseAmount,
            // An older service sends neither: an empty weight is unknown, never zero.
            weightGrams:
                row.weightUnknown || !row.weightKg ? null : decimalToUnits(row.weightKg, 3),
        };
    }
}
