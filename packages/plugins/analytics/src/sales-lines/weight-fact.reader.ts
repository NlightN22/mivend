import { Injectable } from '@nestjs/common';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ContractConsumptionUnavailableError,
    sumDecimals,
    type ConsumptionFigure,
} from '@mivend/plugin-counterparty';
import { ctxQueryBounded } from 'shared';

import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { SalesLinesClient, type SalesLineRow } from './sales-lines.client';

// One call per period and assortment; a contract worker batch is at most 100 commitments.
export const MAX_WEIGHT_GROUPS = 100;
const MAX_PAGES = 60;
const LOOKUP_BATCH = 5_000;

const day = (value: string): Date => new Date(`${value}T00:00:00Z`);
const dayAfter = (value: string): Date => new Date(day(value).getTime() + 86_400_000);

export interface WeightSubject {
    key: string;
    counterpartyErpIds: string[];
    organizationIds: string[];
    // Calendar days, both inclusive.
    from: string;
    to: string;
    manufacturerId: string | null;
    productCategoryId: string | null;
    // Set for a contract commitment: only documents of this ERP contract count.
    contractErpId?: string;
}

// Too large to read is "unavailable" for every caller (card, worker, partner page), never a zero.
const tooLarge = (limit: number): ContractConsumptionUnavailableError =>
    new ContractConsumptionUnavailableError(`the weight read exceeds its limit of ${limit}`, true);

const groupKey = (s: WeightSubject): string =>
    [s.from, s.to, s.manufacturerId, s.productCategoryId].join('|');

// Kilograms of shipped sales net of returns; analytics lines have no contract, so it is read from the document mirror.
@Injectable()
export class WeightFactReader {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly client: SalesLinesClient,
        private readonly currencies: SalesCurrencyResolverService,
    ) {}

    async read(
        ctx: RequestContext,
        subjects: readonly WeightSubject[],
    ): Promise<Map<string, ConsumptionFigure[]>> {
        const groups = new Map<string, WeightSubject[]>();
        for (const s of subjects) groups.set(groupKey(s), [...(groups.get(groupKey(s)) ?? []), s]);
        if (groups.size > MAX_WEIGHT_GROUPS) throw tooLarge(MAX_WEIGHT_GROUPS);
        const result = new Map<string, ConsumptionFigure[]>();
        for (const group of groups.values()) {
            const rows = await this.pages(group);
            const contracts = await this.contractsOf(ctx, group, rows);
            const toCode = await this.currencies.resolver(
                ctx,
                rows.map(r => r.currency),
            );
            const bySet = new Map<string, SalesLineRow[]>();
            for (const row of rows) {
                const list = bySet.get(row.setId);
                if (list) list.push(row);
                else bySet.set(row.setId, [row]);
            }
            for (const subject of group)
                result.set(subject.key, [
                    figureOf(subject, bySet.get(subject.key) ?? [], contracts, toCode),
                ]);
        }
        return result;
    }

    private async pages(group: readonly WeightSubject[]): Promise<SalesLineRow[]> {
        const [first] = group;
        const rows: SalesLineRow[] = [];
        let pageToken = '';
        try {
            for (let page = 0; page < MAX_PAGES; page++) {
                const answer = await this.client.listSalesLines({
                    from: day(first.from),
                    to: dayAfter(first.to),
                    counterpartySets: group.map(s => ({
                        setId: s.key,
                        counterpartyIds: s.counterpartyErpIds,
                    })),
                    productIds: [],
                    manufacturerIds: first.manufacturerId ? [first.manufacturerId] : [],
                    productCategoryIds: first.productCategoryId ? [first.productCategoryId] : [],
                    organizationIds: [...new Set(group.flatMap(s => s.organizationIds))],
                    documentIds: [],
                    pageToken,
                });
                rows.push(...answer.lines);
                if (!answer.nextPageToken) return rows;
                pageToken = answer.nextPageToken;
            }
        } catch (error) {
            if (error instanceof OrderMetricsError) {
                throw new ContractConsumptionUnavailableError(`${error.kind}: ${error.message}`);
            }
            throw error;
        }
        throw tooLarge(MAX_PAGES);
    }

    // Document ERP id to its contract; a document the mirror does not hold is absent.
    private async contractsOf(
        ctx: RequestContext,
        group: readonly WeightSubject[],
        rows: readonly SalesLineRow[],
    ): Promise<Map<string, string>> {
        const found = new Map<string, string>();
        if (!group.some(s => s.contractErpId)) return found;
        const ids = [...new Set(rows.map(r => r.documentId))];
        for (let from = 0; from < ids.length; from += LOOKUP_BATCH) {
            const batch = ids.slice(from, from + LOOKUP_BATCH);
            const documents = await ctxQueryBounded<{ erpId: string; contractId: string | null }>(
                this.connection,
                ctx,
                `SELECT "erpId", "contractId" FROM erp_sales_document WHERE "erpId" = ANY($1::text[])`,
                [batch],
                batch.length,
            );
            for (const d of documents) found.set(d.erpId, d.contractId ?? '');
        }
        return found;
    }
}

function figureOf(
    subject: WeightSubject,
    rows: readonly SalesLineRow[],
    contracts: ReadonlyMap<string, string>,
    toCode: (currency: string) => string,
): ConsumptionFigure {
    const weights: string[] = [];
    const amounts = new Map<string, string[]>();
    const unknown = new Set<string>();
    let lines = 0;
    for (const row of rows) {
        if (subject.contractErpId) {
            const contract = contracts.get(row.documentId);
            if (!contract) unknown.add(row.documentId);
            if (contract !== subject.contractErpId) continue;
        }
        if (!row.weightUnknown) {
            weights.push(row.weightKg);
            continue;
        }
        lines += 1;
        if (row.amountUnknown) continue;
        const code = toCode(row.currency);
        amounts.set(code, [...(amounts.get(code) ?? []), row.amount]);
    }
    return {
        currency: '',
        quantity: '0',
        amount: '0',
        weightKg: sumDecimals(weights),
        leftOut: {
            lines,
            unknownDocuments: unknown.size,
            amounts: [...amounts].map(([currency, list]) => ({
                currency,
                amount: sumDecimals(list),
            })),
        },
    };
}
