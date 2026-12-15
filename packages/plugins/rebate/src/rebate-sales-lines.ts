import type { RequestContext } from '@vendure/core';

import { RebateFactPort } from './rebate-fact-source';
import type { RebateGoodsCondition, RebateScopeOwner } from './rebate-turnover-filter';

// Quantity is in thousandths and signed, null when the source has none; amounts are minor units, negative for a return.
export interface SalesLine {
    documentId: string;
    documentType: 'sale' | 'return';
    documentDate: string;
    documentNumber: string | null;
    baseDocumentId: string | null;
    productErpId: string;
    quantity: number | null;
    baseAmount: number;
}

export interface SalesLinesQuery {
    partnerUuid: string;
    currency: string;
    // Inclusive days; with documentIds they only bound which counterparty links count.
    from: string;
    to: string;
    counterpartyIds: number[] | null;
    condition: RebateGoodsCondition | null;
    documentIds?: string[];
}

export interface RebateSalesLinesSource {
    fetch(ctx: RequestContext, query: SalesLinesQuery): Promise<SalesLine[] | null>;
}

const MAX_CONDITIONS = 20;
const lineKey = (l: SalesLine): string =>
    `${l.documentId}|${l.productErpId}|${l.baseDocumentId ?? ''}`;

// The analytics adapter registers itself here; without one the lines are unknown, never empty.
export class RebateSalesLinesPort {
    private source: RebateSalesLinesSource | null = null;

    constructor(private readonly facts: RebateFactPort) {}

    register(source: RebateSalesLinesSource): void {
        this.source = source;
    }

    // The lines of the sales the turnover counts: any include condition, none of the excluded ones.
    async lines(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        query: Omit<SalesLinesQuery, 'counterpartyIds' | 'condition'>,
    ): Promise<SalesLine[] | null> {
        if (!this.source) return null;
        const filter = await this.facts.linesScope(ctx, owner, query.partnerUuid);
        if (filter === null || filter === 'outside') return null;
        const includes = filter?.include.length ? filter.include : [null];
        const excludes = filter?.exclude ?? [];
        if (includes.length > MAX_CONDITIONS || excludes.length > MAX_CONDITIONS) return null;
        const counterpartyIds = filter?.counterpartyIds ?? null;
        const kept = new Map<string, SalesLine>();
        for (const condition of includes) {
            const rows = await this.source.fetch(ctx, { ...query, counterpartyIds, condition });
            if (!rows) return null;
            for (const row of rows) kept.set(lineKey(row), row);
        }
        for (const condition of excludes) {
            const rows = await this.source.fetch(ctx, { ...query, counterpartyIds, condition });
            if (!rows) return null;
            for (const row of rows) kept.delete(lineKey(row));
        }
        return [...kept.values()];
    }
}
