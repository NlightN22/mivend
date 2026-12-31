import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CATEGORY_SLUG_PREFIX, ctxQueryBounded } from 'shared';

export interface ProductGroupOption {
    id: string;
    name: string;
    path: string;
    depth: number;
}

const MAX_DEPTH = 12;
const PAGE_CEILING = 100;
const NAMES_CEILING = 5_000;

function groupsSql(filter: string): string {
    return `WITH RECURSIVE
          hit AS (
            SELECT DISTINCT ON (c.id) c.id, c."parentId" AS parent, t."name" AS name
              FROM "collection" c JOIN "collection_translation" t ON t."baseId" = c.id
             WHERE t."slug" LIKE '${CATEGORY_SLUG_PREFIX}%' AND ${filter}
             ORDER BY c.id, t."name" ASC),
          page AS (SELECT id, parent, name FROM hit ORDER BY name ASC, id ASC LIMIT $2),
          up("start", "parent", "depth", "seen", "label") AS (
            SELECT g.id, g.parent, 0, ARRAY[g.id], NULL::text FROM page g
            UNION ALL
            SELECT u."start", p."parentId", u."depth" + 1, u."seen" || p.id, a."name"
              FROM up u
              JOIN "collection" p ON p.id = u."parent" AND p."parentId" IS NOT NULL
              CROSS JOIN LATERAL (
                SELECT x."name" FROM "collection_translation" x WHERE x."baseId" = p.id
                 ORDER BY x."languageCode" ASC LIMIT 1) a
             WHERE u."depth" < ${MAX_DEPTH} AND NOT p.id = ANY(u."seen"))
          SELECT g.id::text AS id, g.name AS name,
                 COALESCE(string_agg(u."label", ' / ' ORDER BY u."depth" DESC), '') AS path,
                 CAST(count(u."label") AS int) AS depth
            FROM page g LEFT JOIN up u ON u."start" = g.id
           GROUP BY g.id, g.name
           ORDER BY g.name ASC, g.id ASC`;
}

type Row = { id: string; name: string; path: string; depth: number };

// A page of category groups matching the text, each with its ancestor path (the root collection left out).
export function searchProductGroups(
    connection: TransactionalConnection,
    ctx: RequestContext,
    like: string,
    limit: number,
): Promise<ProductGroupOption[]> {
    const sql = groupsSql(`t."name" ILIKE $1 ESCAPE '\\'`);
    return ctxQueryBounded<Row>(connection, ctx, sql, [like, limit], PAGE_CEILING);
}

// The category groups with the given ids, each with its ancestor path; an id that is not a group is absent.
export function productGroupsByIds(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ids: readonly string[],
): Promise<ProductGroupOption[]> {
    const numeric = ids.filter(id => /^\d+$/.test(id));
    return ctxQueryBounded<Row>(
        connection,
        ctx,
        groupsSql('c.id = ANY($1::int[])'),
        [numeric, numeric.length || 1],
        NAMES_CEILING,
    );
}
