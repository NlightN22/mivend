import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CATEGORY_SLUG_PREFIX, ctxQueryBounded } from 'shared';

import { productGroupsByIds, searchProductGroups } from './product-group-options';
import type { MemberDimension } from './types';

export interface SubjectOption {
    subjectId: string;
    name: string;
    path: string;
    depth: number;
}

const MAX_TAKE = 20;
const PAGE_CEILING = 100;
const NAMES_CEILING = 5_000;
export const likeTerm = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// One row source per dimension: the id a set member stores and the name shown for it, from the real masters.
interface Source {
    from: string;
    id: string;
    name: string;
    where: string;
    // A source that can return one id twice keeps one row per id.
    distinct?: boolean;
}

const SOURCES: Record<MemberDimension, Source> = {
    brand: {
        from: '"manufacturer"',
        id: '"externalId"',
        name: '"name"',
        where: '"isActive" AND "name" IS NOT NULL',
    },
    productGroup: {
        from: `"collection" c JOIN "collection_translation" t ON t."baseId" = c.id`,
        id: 'c.id::text',
        name: 't."name"',
        where: `t."slug" LIKE '${CATEGORY_SLUG_PREFIX}%'`,
        distinct: true,
    },
    customerGroup: {
        from: '"counterparty_group_erp"',
        id: '"id"::text',
        name: '"name"',
        where: '"isDeleted" = false AND "name" IS NOT NULL',
    },
    priceType: { from: '"price_type"', id: '"code"', name: '"name"', where: '"isActive"' },
    organization: {
        from: '"organization_requisites"',
        id: '"erpId"',
        name: '"legalName"',
        where: '"legalName" IS NOT NULL',
    },
};

// Reads the master tables of other plugins directly: these are pickers and names, never data a set owns.
@Injectable()
export class SliceSubjectSourcesService {
    constructor(private readonly connection: TransactionalConnection) {}

    // A page of at most 20 members of a dimension whose name contains the text.
    async search(
        ctx: RequestContext,
        dimension: MemberDimension,
        term: string | null | undefined,
        take: number | null | undefined,
    ): Promise<SubjectOption[]> {
        const limit = Math.min(Math.max(Math.trunc(take ?? MAX_TAKE), 1), MAX_TAKE);
        const like = likeTerm(term?.trim() ?? '');
        if (dimension === 'productGroup') {
            const groups = await searchProductGroups(this.connection, ctx, like, limit);
            return groups.map(g => ({
                subjectId: g.id,
                name: g.name,
                path: g.path,
                depth: g.depth,
            }));
        }
        const s = SOURCES[dimension];
        const rows = await ctxQueryBounded<{ id: string; name: string }>(
            this.connection,
            ctx,
            `SELECT id, name FROM (
                SELECT ${s.distinct ? 'DISTINCT ON (' + s.id + ') ' : ''}${s.id} AS id, ${s.name} AS name
                  FROM ${s.from} WHERE ${s.where} AND ${s.name} ILIKE $1 ESCAPE '\\'
                 ORDER BY ${s.distinct ? s.id + ', ' : ''}${s.name} ASC LIMIT $2) AS page
              ORDER BY name ASC`,
            [like, limit],
            PAGE_CEILING,
        );
        return rows.map(row => ({ subjectId: row.id, name: row.name, path: '', depth: 0 }));
    }

    // Names of known ids; an id the master does not hold is absent from the map.
    async names(
        ctx: RequestContext,
        dimension: MemberDimension,
        ids: readonly string[],
    ): Promise<Map<string, string>> {
        const wanted = [...new Set(ids)];
        const result = new Map<string, string>();
        if (wanted.length === 0) return result;
        const s = SOURCES[dimension];
        const rows = await ctxQueryBounded<{ id: string; name: string }>(
            this.connection,
            ctx,
            `SELECT id, name FROM (
                SELECT ${s.distinct ? 'DISTINCT ON (' + s.id + ') ' : ''}${s.id} AS id, ${s.name} AS name
                  FROM ${s.from} WHERE ${s.where} AND ${s.id} = ANY($1)
                 ORDER BY ${s.distinct ? s.id + ', ' : ''}${s.name} ASC) AS found`,
            [wanted],
            NAMES_CEILING,
        );
        for (const row of rows) result.set(row.id, row.name);
        return result;
    }

    // Ancestor path and depth of product groups; other dimensions are flat and have none.
    async paths(
        ctx: RequestContext,
        dimension: MemberDimension,
        ids: readonly string[],
    ): Promise<Map<string, { path: string; depth: number }>> {
        const result = new Map<string, { path: string; depth: number }>();
        if (dimension !== 'productGroup' || ids.length === 0) return result;
        for (const g of await productGroupsByIds(this.connection, ctx, [...new Set(ids)])) {
            result.set(g.id, { path: g.path, depth: g.depth });
        }
        return result;
    }

    // The ids among the wanted ones that the master does not hold.
    async unknown(
        ctx: RequestContext,
        dimension: MemberDimension,
        ids: readonly string[],
    ): Promise<string[]> {
        const known = await this.names(ctx, dimension, ids);
        return [...new Set(ids)].filter(id => !known.has(id));
    }
}
