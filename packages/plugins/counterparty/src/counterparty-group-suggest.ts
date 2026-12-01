import type { SelectQueryBuilder } from 'typeorm';

const MAX_DEPTH = 12;

// `id:label` as the filter builder reads it: the id travels to the server, the label is what people see.
export function encodeGroupToken(id: string, label: string): string {
    return `${id.replace(/%/g, '%25').replace(/:/g, '%3A')}:${label}`;
}

// Groups (with their ancestor path) holding at least one counterparty of the viewer's list in their subtree.
// Labels with no group row stay pickable as roots, so a counterparty never loses its group.
export async function suggestGroupTokens(
    visible: SelectQueryBuilder<object>,
    prefix: string,
    take: number,
): Promise<string[]> {
    const holders = visible.clone().select('NULLIF(c."erpGroupLabel", \'\')', 'gid').orderBy();
    const rows = await visible.connection
        .createQueryBuilder()
        .select('x.*')
        .from(
            `(WITH RECURSIVE
              direct("gid", "n") AS (
                SELECT v."gid", count(*) FROM (${holders.getQuery()}) v WHERE v."gid" IS NOT NULL GROUP BY v."gid"),
              node("id", "name", "parent") AS (
                SELECT g."erpId", COALESCE(NULLIF(g."name", ''), g."erpId"), NULLIF(g."parentId", '')
                  FROM "counterparty_group_erp" g
                UNION ALL
                SELECT d."gid", d."gid", NULL FROM direct d
                  WHERE NOT EXISTS (SELECT 1 FROM "counterparty_group_erp" g WHERE g."erpId" = d."gid")),
              up("start", "id", "parent", "depth", "seen") AS (
                SELECT n."id", n."id", n."parent", 1, ARRAY[n."id"] FROM node n
                UNION ALL
                SELECT u."start", p."id", p."parent", u."depth" + 1, u."seen" || p."id"
                  FROM up u JOIN node p ON p."id" = u."parent"
                  WHERE u."depth" < ${MAX_DEPTH} AND NOT p."id" = ANY(u."seen")),
              paths("id", "path") AS (
                SELECT u."start", string_agg(n."name", ' / ' ORDER BY u."depth" DESC)
                  FROM up u JOIN node n ON n."id" = u."id" GROUP BY u."start"),
              down("root", "id") AS (
                SELECT n."id", n."id" FROM node n
                UNION
                SELECT d."root", n."id" FROM down d JOIN node n ON n."parent" = d."id"),
              counts("root", "n") AS (
                SELECT d."root", CAST(sum(h."n") AS int) FROM down d JOIN direct h ON h."gid" = d."id" GROUP BY d."root")
              SELECT p."id" AS "gid", p."path" AS "path", c."n" AS "n"
                FROM paths p JOIN counts c ON c."root" = p."id"
                WHERE :groupPrefix = '' OR lower(p."path") LIKE '%' || lower(:groupPrefix) || '%' ESCAPE '\\'
                ORDER BY lower(p."path") COLLATE "C", p."id"
                LIMIT :groupTake)`,
            'x',
        )
        .limit(take)
        .setParameters({
            ...holders.getParameters(),
            groupPrefix: prefix.replace(/[\\%_]/g, '\\$&'),
            groupTake: take,
        })
        .getRawMany<{ gid: string; path: string; n: number }>();
    return rows.map(r => encodeGroupToken(r.gid, `${r.path} (${r.n})`));
}
