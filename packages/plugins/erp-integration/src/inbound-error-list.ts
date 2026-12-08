import type { RequestContext } from '@vendure/core';
import { CAPPED_COUNT_CEILING, QueryTooLargeError, cappedCountQuery } from 'shared';
import type { InboundErrorRow } from 'shared';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { applyList } from './list-query';
import { parsePaging } from './list-options';
import type { ListOptionsInput } from './list-options';

export interface ListSource {
    filterFields: Readonly<Record<string, string>>;
    sortFields: Readonly<Record<string, string>>;
    createQuery(ctx: RequestContext): SelectQueryBuilder<ObjectLiteral>;
    toRow(entity: ObjectLiteral): InboundErrorRow;
}

export interface InboundErrorPage {
    items: InboundErrorRow[];
    totalItems: number;
    totalItemsCapped: boolean;
}

type SortKey = 'updatedAt' | 'stream' | 'entityId' | 'status';
interface SortEntry {
    field: SortKey;
    desc: boolean;
}

function sortEntries(options: ListOptionsInput): SortEntry[] {
    const entries = Object.entries(options.sort ?? {})
        .filter(([, direction]) => direction)
        .map(([field, direction]) => ({ field: field as SortKey, desc: direction === 'DESC' }));
    return entries.length > 0 ? entries : [{ field: 'updatedAt', desc: true }];
}

function compareValues(a: unknown, b: unknown): number {
    const x = a instanceof Date ? a.getTime() : (a as string);
    const y = b instanceof Date ? b.getTime() : (b as string);
    return x < y ? -1 : x > y ? 1 : 0;
}

async function readSource(
    source: ListSource,
    ctx: RequestContext,
    options: ListOptionsInput,
    window: number,
): Promise<{ rows: InboundErrorRow[]; counted: number }> {
    const qb = source.createQuery(ctx);
    applyList(qb, options, source.filterFields, source.sortFields, {
        column: source.sortFields.updatedAt,
        direction: 'DESC',
    });
    const raw = await cappedCountQuery(qb).getRawOne<{ total: string }>();
    const counted = Number(raw?.total ?? 0);
    if (counted === 0) return { rows: [], counted };
    const entities = await qb.clone().take(window).getMany();
    return { rows: entities.map(entity => source.toRow(entity)), counted };
}

// Each source returns its first skip+take rows in the requested order; the merged page is cut from their merge.
export async function listMergedInboundErrors(
    ctx: RequestContext,
    options: ListOptionsInput,
    sources: ListSource[],
): Promise<InboundErrorPage> {
    const { skip, take } = parsePaging(options);
    if (skip > CAPPED_COUNT_CEILING) throw new QueryTooLargeError(CAPPED_COUNT_CEILING);
    const parts = await Promise.all(sources.map(s => readSource(s, ctx, options, skip + take)));
    const entries = sortEntries(options);
    const merged = parts.flatMap(p => p.rows);
    merged.sort((a, b) => {
        for (const { field, desc } of entries) {
            const result = compareValues(a[field], b[field]);
            if (result !== 0) return desc ? -result : result;
        }
        return 0;
    });
    const counted = parts.reduce((sum, p) => sum + p.counted, 0);
    return {
        items: merged.slice(skip, skip + take),
        totalItems: Math.min(counted, CAPPED_COUNT_CEILING),
        totalItemsCapped: counted > CAPPED_COUNT_CEILING,
    };
}
