import { effectiveRangeCte, SqlParams, type ProductRuleRow } from 'shared';

// Names exactly the (product, period) rows of a set, so a confirmation never covers rows the caller was not shown.
export const gainDigestSql = (from: string): string =>
    `(SELECT encode(sha256(convert_to(COALESCE(string_agg(concat_ws(':', "productId", "validFrom", "validTo"),
        ',' ORDER BY "productId", "validFrom"), ''), 'UTF8')), 'hex') FROM ${from})`;

// A gain is what the saved rules give from `day` on and the saved range does not hold yet.
// CTE list ending in `gain_range` (the missing periods) and `after_range` (the saved range with them added).
export function gainCte(
    territoryId: number,
    rules: readonly ProductRuleRow[],
    day: string,
    params: SqlParams,
): { cte: string; territoryRef: string } {
    const effective = effectiveRangeCte(rules, day, params);
    const territoryRef = params.add(territoryId);
    const dayRef = params.add(day);
    const cte = `${effective},
        held AS (SELECT "productId", range_agg(daterange("validFrom", "validTo")) AS mr
            FROM territory_product_range
            WHERE "territoryId" = ${territoryRef} AND ("validTo" IS NULL OR "validTo" > ${dayRef}::date)
            GROUP BY "productId"),
        wanted AS (SELECT "productId", range_agg(daterange("validFrom", "validTo")) AS mr
            FROM eff_range GROUP BY "productId"),
        gain_range AS (SELECT w."productId", lower(s) AS "validFrom", upper(s) AS "validTo"
            FROM wanted w LEFT JOIN held h USING ("productId")
            CROSS JOIN LATERAL unnest(w.mr - COALESCE(h.mr, '{}'::datemultirange)) s),
        after_range AS (SELECT "productId", "validFrom", "validTo" FROM territory_product_range
            WHERE "territoryId" = ${territoryRef}
            UNION ALL SELECT "productId", "validFrom", "validTo" FROM gain_range)`;
    return { cte, territoryRef };
}
