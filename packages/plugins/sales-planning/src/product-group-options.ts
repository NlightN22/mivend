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

// A page of category groups matching the text, each with its ancestor path (the root collection left out).
export async function searchProductGroups(
    connection: TransactionalConnection,
    ctx: RequestContext,
    like: string,
    limit: number,
): Promise<ProductGroupOption[]> {
    const rows = await ctxQueryBounded<{ id: string; name: string; path: string; depth: number }>(
        connection,
        ctx,
        `WITH RECURSIVE
          hit AS (
            SELECT DISTINCT ON (c.id) c.id, c."parentId" AS parent, t."name" AS name
              FROM "collection" c JOIN "collection_translation" t ON t."baseId" = c.id
             WHERE t."slug" LIKE '${CATEGORY_SLUG_PREFIX}%' AND t."name" ILIKE $1 ESCAPE '\\'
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
           ORDER BY g.name ASC, g.id ASC`,
        [like, limit],
        PAGE_CEILING,
    );
    return rows;
}
