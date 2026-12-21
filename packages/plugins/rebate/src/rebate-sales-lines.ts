import type { RequestContext } from '@vendure/core';

import type { AssortmentItemRef } from './rebate-assortment';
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
    // Net weight in grams, signed; absent or null when the source cannot say.
    weightGrams?: number | null;
}

export interface SalesLinesQuery {
    partnerUuid: string;
    currency: string;
    // Inclusive days; with documentIds they only bound which counterparty links count.
    from: string;
    to: string;
    counterpartyIds: number[] | null;
    countedUntil?: Record<string, string>;
    condition: RebateGoodsCondition | null;
    documentIds?: string[];
    // Goods of a partner commitment; a document with its own scope conditions cannot be restricted by them.
    goods?: RebateGoodsCondition;
    // Told when the source last calculated the rows it returns.
    onDataAsOf?: (date: Date) => void;
}

export interface RebateSalesLinesSource {
    fetch(ctx: RequestContext, query: SalesLinesQuery): Promise<SalesLine[] | null>;
}

const MAX_CONDITIONS = 20;
const ITEM_LIST: Record<AssortmentItemRef['kind'], keyof RebateGoodsCondition> = {
    product: 'productIds',
    brand: 'manufacturerIds',
    category: 'productCategoryIds',
};
const lineKey = (l: SalesLine): string =>
    `${l.documentId}|${l.productErpId}|${l.baseDocumentId ?? ''}`;

// The analytics adapter registers itself here; without one the lines are unknown, never empty.
export class RebateSalesLinesPort {
    private source: RebateSalesLinesSource | null = null;

    constructor(private readonly facts: RebateFactPort) {
        facts.useLines(this);
    }

    register(source: RebateSalesLinesSource): void {
        this.source = source;
    }

    // Per item, the lines of the sales the turnover counts that belong to it (signed, returns in the window included).
    async itemLines(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        query: Omit<SalesLinesQuery, 'counterpartyIds' | 'condition' | 'countedUntil'>,
        items: AssortmentItemRef[],
    ): Promise<SalesLine[][] | null> {
        if (!this.source) return null;
        const filter = await this.facts.linesScope(ctx, owner, query.partnerUuid);
        if (filter === null || filter === 'outside') return null;
        const scoped = filter?.include.length || filter?.exclude.length;
        const kept = scoped ? await this.lines(ctx, owner, query) : null;
        if (scoped && !kept) return null;
        const keys = kept ? new Set(kept.map(lineKey)) : null;
        const counterpartyIds = filter?.counterpartyIds ?? null;
        const countedUntil = filter?.countedUntil;
        const out: SalesLine[][] = [];
        for (const item of items) {
            const rows = await this.source.fetch(ctx, {
                ...query,
                counterpartyIds,
                countedUntil,
                condition: { [ITEM_LIST[item.kind]]: [item.erpId] },
            });
            if (!rows) return null;
            out.push(keys ? rows.filter(r => keys.has(lineKey(r))) : rows);
        }
        return out;
    }

    // The lines of the sales the turnover counts: any include condition, none of the excluded ones.
    async lines(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        {
            goods,
            ...query
        }: Omit<SalesLinesQuery, 'counterpartyIds' | 'condition' | 'countedUntil'>,
    ): Promise<SalesLine[] | null> {
        if (!this.source) return null;
        const filter = await this.facts.linesScope(ctx, owner, query.partnerUuid);
        if (filter === null || filter === 'outside') return null;
        if (goods && (filter?.include.length || filter?.exclude.length)) return null;
        const includes = filter?.include.length ? filter.include : [goods ?? null];
        const excludes = filter?.exclude ?? [];
        if (includes.length > MAX_CONDITIONS || excludes.length > MAX_CONDITIONS) return null;
        const counterpartyIds = filter?.counterpartyIds ?? null;
        const countedUntil = filter?.countedUntil;
        const kept = new Map<string, SalesLine>();
        for (const condition of includes) {
            const rows = await this.source.fetch(ctx, {
                ...query,
                counterpartyIds,
                countedUntil,
                condition,
            });
            if (!rows) return null;
            for (const row of rows) kept.set(lineKey(row), row);
        }
        for (const condition of excludes) {
            const rows = await this.source.fetch(ctx, {
                ...query,
                counterpartyIds,
                countedUntil,
                condition,
            });
            if (!rows) return null;
            for (const row of rows) kept.delete(lineKey(row));
        }
        return [...kept.values()];
    }
}
